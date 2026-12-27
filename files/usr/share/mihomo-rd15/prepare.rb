#!/usr/bin/env ruby
# frozen_string_literal: true

# Convert a generic Clash/Mihomo YAML subscription into a low-memory runtime
# configuration for the RD15 launcher. The source file is never modified.

require "digest"
require "yaml"

$stdout.sync = true
$stderr.sync = true

# Converting rules by spawning another Mihomo process is not viable on this
# 256 MiB target while WiFi is active. Keep rules inline and avoid loading the
# GeoIP database below to lower startup heap.
MIN_RUN = 1_000_000
PREFIX = "rd15_mem_"

def uci_get(name, default = "")
  IO.popen(
    ["uci", "-q", "get", "mihomo_rd15.main.#{name}"],
    err: File::NULL,
    &:read
  ).strip.then { |value| value.empty? ? default : value }
rescue StandardError
  default
end

source_path = ARGV[0]
output_path = ARGV[1]
core_path = ARGV[2]
provider_dir = ARGV[3]

unless source_path && File.file?(source_path) &&
       output_path && core_path && File.executable?(core_path) && provider_dir
  warn "mihomo-rd15: missing source/output/core/provider directory"
  exit 1
end

begin
  value = YAML.load_file(source_path)
  unless value.is_a?(Hash)
    raise "source YAML is not a mapping"
  end
  unless value["proxies"].is_a?(Array) || value["proxy-providers"].is_a?(Hash)
    raise "source YAML contains neither proxies nor proxy-providers"
  end

  ipv6_enabled = uci_get("ipv6_enable", "0") == "1"
  tun_stack = uci_get("tun_stack", "system")
  tun_stack = "system" unless %w[system gvisor mixed].include?(tun_stack)
  log_level = uci_get("log_level", "warning")
  log_level = "warning" unless %w[silent error warning info debug].include?(log_level)
  auto_route = uci_get("auto_route", "1") == "1"
  auto_redirect = uci_get("auto_redirect", "1") == "1"
  dns_hijack = uci_get("dns_hijack", "1") == "1"
  selected_node = uci_get("node", "")

  # Deterministic split DNS without loading the large GeoSite database.
  dns = value["dns"].is_a?(Hash) ? value["dns"] : {}
  dns.delete("nameserver-policy")
  dns["enable"] = true
  dns["listen"] = "127.0.0.1:1053"
  dns["ipv6"] = ipv6_enabled
  unless %w[fake-ip redir-host].include?(dns["enhanced-mode"])
    dns["enhanced-mode"] = "fake-ip"
  end
  dns["fake-ip-range"] = "198.18.0.1/16" if dns["fake-ip-range"].to_s.empty?
  dns["respect-rules"] = false
  dns["nameserver"] = [
    "https://223.5.5.5/dns-query",
    "https://120.53.53.53/dns-query",
    "https://223.6.6.6/dns-query"
  ]
  dns["fallback"] = [
    "https://1.1.1.1/dns-query",
    "https://8.8.8.8/dns-query",
    "https://1.0.0.1/dns-query",
    "https://8.8.4.4/dns-query"
  ]
  dns["default-nameserver"] = ["223.5.5.5", "119.29.29.29"]
  dns["proxy-server-nameserver"] = [
    "https://223.5.5.5/dns-query",
    "https://120.53.53.53/dns-query"
  ]
  fallback_filter = dns["fallback-filter"].is_a?(Hash) ? dns["fallback-filter"] : {}
  fallback_filter["geoip"] = false
  fallback_filter.delete("geoip-code")
  dns["fallback-filter"] = fallback_filter
  value["dns"] = dns

  %w[external-ui external-ui-name external-ui-url
     external-controller external-controller-tls secret
     port socks-port mixed-port redir-port tproxy-port listeners].each do |key|
    value.delete(key)
  end
  # Router-native transparent proxy: no TUN device. fw4/nftables redirects
  # LAN TCP+UDP into the TProxy port. A loopback-only mixed port is used by
  # the LuCI manual connection check and is blocked from LAN by firewall.nft.
  value["mixed-port"] = 7890
  value["redir-port"] = 7892
  value["tproxy-port"] = 7895
  value["allow-lan"] = true
  value["bind-address"] = "*"
  value["ipv6"] = ipv6_enabled
  value["log-level"] = log_level
  value["find-process-mode"] = "off"
  value["unified-delay"] = false
  value["tcp-concurrent"] = false
  value["geodata-loader"] = "memconservative"
  if value["sniffer"].is_a?(Hash)
    value["sniffer"]["enable"] = false
  end
  profile = value["profile"].is_a?(Hash) ? value["profile"] : {}
  profile["store-selected"] = true
  value["profile"] = profile

  # Remove entries that cannot be useful on this device, using only generic
  # properties: loopback placeholders, IPv6 literals when IPv6 is disabled,
  # and earlier duplicates of an identical proxy definition.
  if value["proxies"].is_a?(Array)
    signatures = {}
    value["proxies"].each do |proxy|
      next unless proxy.is_a?(Hash)

      signature = Marshal.dump(proxy.reject { |key, _| key.to_s == "name" })
      signatures[signature] = proxy["name"]
    end

    removed_names = {}
    kept_proxies = []
    value["proxies"].each do |proxy|
      next unless proxy.is_a?(Hash)

      name = proxy["name"]
      server = proxy["server"].to_s
      signature = Marshal.dump(proxy.reject { |key, _| key.to_s == "name" })
      loopback = ["127.0.0.1", "0.0.0.0", "::1"].include?(server)
      unusable_v6 = !ipv6_enabled && server.include?(":")
      earlier_duplicate = signatures[signature] != name
      if loopback || unusable_v6 || earlier_duplicate
        removed_names[name] = true
      else
        kept_proxies << proxy
      end
    end
    value["proxies"] = kept_proxies

    if value["proxy-groups"].is_a?(Array)
      value["proxy-groups"].each do |group|
        next unless group.is_a?(Hash) && group["proxies"].is_a?(Array)

        group["proxies"].reject! { |name| removed_names[name] }
      end
    end
    puts "mihomo-rd15: filtered #{removed_names.length} loopback/IPv6/duplicate proxies"
  end

  # Compact large contiguous rule runs into Mihomo's precompiled MRS format.
  rules = value["rules"]
  # Global low-memory mode: retain all proxies and policy groups, but replace
  # thousands of inline rules with one MATCH rule to avoid OOM on 256 MiB RAM.
  groups = value["proxy-groups"].is_a?(Array) ? value["proxy-groups"] : []
  main_group = groups.find { |g| g.is_a?(Hash) && g["type"] == "select" && g["name"] }
  if main_group.nil? && value["proxies"].is_a?(Array) && !value["proxies"].empty?
    proxy_names = value["proxies"].filter_map { |p| p["name"].to_s if p.is_a?(Hash) }
    main_group = { "name" => "RD15-PROXY", "type" => "select", "proxies" => proxy_names }
    groups.unshift(main_group)
    value["proxy-groups"] = groups
  end
  if main_group
    value["rules"] = ["MATCH,#{main_group['name']}"]
    value.delete("rule-providers")
    puts "mihomo-rd15: global low-memory route via #{main_group['name']}"
  end
  rules = value["rules"]
  if rules.is_a?(Array) && !rules.empty?
    Dir.mkdir(provider_dir) unless Dir.exist?(provider_dir)
    descriptor = lambda do |rule|
      next nil unless rule.is_a?(String)

      fields = rule.split(",")
      case fields[0]
      when "DOMAIN", "DOMAIN-SUFFIX"
        next nil unless fields.length == 3 && !fields[1].empty? && !fields[2].empty?

        [fields[0], "domain", fields[2], []]
      when "IP-CIDR", "IP-CIDR6"
        next nil unless fields.length >= 3 && !fields[1].empty? && !fields[2].empty?

        [fields[0], "ipcidr", fields[2], fields[3..].reject(&:empty?)]
      end
    end

    runs = []
    index = 0
    while index < rules.length
      first = descriptor.call(rules[index])
      unless first
        index += 1
        next
      end
      finish = index + 1
      while finish < rules.length
        other = descriptor.call(rules[finish])
        break unless other && other == first

        finish += 1
      end
      if finish - index >= MIN_RUN
        runs << {
          start: index,
          finish: finish,
          kind: first[0],
          behavior: first[1],
          policy: first[2],
          options: first[3],
          rules: rules[index...finish]
        }
      end
      index = finish
    end

    if !runs.empty?
      existing = value["rule-providers"]
      if existing.nil? || existing.is_a?(Hash)
        new_providers = {}
        new_rules = []
        cursor = 0
        converted = 0
        run_no = 0

        runs.each do |run|
          new_rules.concat(rules[cursor...run[:start]])
          begin
            payloads = run[:rules].map do |rule|
              matcher = rule.split(",")[1]
              run[:kind] == "DOMAIN-SUFFIX" ? "+.#{matcher}" : matcher
            end.uniq
            digest = Digest::SHA256.hexdigest(
              "#{run[:behavior]}\0#{payloads.join("\n")}"
            )[0, 16]
            filename = "#{PREFIX}#{digest}.mrs"
            target = File.join(provider_dir, filename)
            unless File.file?(target) && File.size?(target)
              run_no += 1
              tag = "#{Process.pid}-#{run_no}"
              source = File.join("/tmp", "mihomo-rd15-rules-#{tag}.txt")
              temporary = File.join(provider_dir, ".mihomo-rd15-#{tag}.mrs")
              begin
                File.binwrite(source, payloads.join("\n") + "\n")
                GC.start
                ok = system(
                  {
                    "GOMEMLIMIT" => "8MiB",
                    "GOGC" => "5",
                    "GOMAXPROCS" => "1"
                  },
                  core_path, "convert-ruleset", run[:behavior], "text",
                  source, temporary, out: File::NULL, err: File::NULL
                )
                unless ok && File.file?(temporary) && File.size?(temporary)
                  raise "convert-ruleset failed"
                end
                File.rename(temporary, target)
              ensure
                File.delete(source) if File.exist?(source)
                File.delete(temporary) if File.exist?(temporary)
              end
            end
            provider_name = "#{PREFIX}#{digest}"
            new_providers[provider_name] = {
              "type" => "file",
              "behavior" => run[:behavior],
              "format" => "mrs",
              "path" => "./rule_provider/#{filename}"
            }
            new_rules << ["RULE-SET", provider_name, run[:policy], *run[:options]].join(",")
            converted += run[:rules].length
          rescue StandardError => e
            # Keep this run inline when the core cannot convert it.
            new_rules.concat(run[:rules])
            puts "mihomo-rd15: rule run left inline: #{e.message}"
          end
          cursor = run[:finish]
        end
        new_rules.concat(rules[cursor..])
        value["rule-providers"] = (existing || {}).merge(new_providers)
        value["rules"] = new_rules
        puts "mihomo-rd15: #{converted} rules -> #{new_providers.length} MRS providers"
      end
    end
  end

  # Avoid startup probe storms. The post-deduplication first real node wins
  # unless the user chose a node in UCI.
  selected_found = selected_node.empty?
  if value["proxy-groups"].is_a?(Array)
    value["proxy-groups"].each do |group|
      next unless group.is_a?(Hash)

      if ["url-test", "fallback"].include?(group["type"])
        group["type"] = "select"
        %w[url interval tolerance lazy].each { |key| group.delete(key) }
      end
      next if selected_node.empty? || group["type"] != "select" ||
              !group["proxies"].is_a?(Array) || !group["proxies"].include?(selected_node)

      group["proxies"].delete(selected_node)
      group["proxies"].unshift(selected_node)
      selected_found = true
    end
  end
  puts "mihomo-rd15: selected node not found: #{selected_node}" unless selected_found

  # The user explicitly chose router TProxy instead of TUN mode.
  value.delete("tun")

  Dir.mkdir(File.dirname(output_path)) unless Dir.exist?(File.dirname(output_path))
  File.open(output_path, "w", 0o600) { |file| YAML.dump(value, file) }
  puts "mihomo-rd15: runtime ready (#{File.size(output_path)} bytes)"
rescue StandardError => e
  warn "mihomo-rd15: prepare failed: #{e.class}: #{e.message}"
  exit 1
end
