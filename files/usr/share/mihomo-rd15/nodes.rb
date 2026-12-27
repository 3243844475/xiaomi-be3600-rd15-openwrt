#!/usr/bin/env ruby
# frozen_string_literal: true

# List real proxy names from any imported Clash/Mihomo YAML. This lets the
# LuCI page offer a node selector without binding to a particular provider.

require "yaml"

def uci_get(name, default = "")
  IO.popen(
    ["uci", "-q", "get", "mihomo_rd15.main.#{name}"],
    err: File::NULL,
    &:read
  ).strip.then { |value| value.empty? ? default : value }
rescue StandardError
  default
end

source = ARGV[0]
unless source && File.file?(source)
  warn "mihomo-rd15: configuration not found"
  exit 1
end

begin
  value = YAML.load_file(source)
  unless value.is_a?(Hash) && value["proxies"].is_a?(Array)
    warn "mihomo-rd15: YAML contains no proxies list"
    exit 1
  end

  ipv6_enabled = uci_get("ipv6_enable", "0") == "1"
  signatures = {}
  value["proxies"].each do |proxy|
    next unless proxy.is_a?(Hash)

    signature = Marshal.dump(proxy.reject { |key, _| key.to_s == "name" })
    signatures[signature] = proxy["name"]
  end

  seen = {}
  value["proxies"].each do |proxy|
    next unless proxy.is_a?(Hash)

    name = proxy["name"].to_s.gsub(/[\r\n\t]+/, " ").strip
    server = proxy["server"].to_s
    signature = Marshal.dump(proxy.reject { |key, _| key.to_s == "name" })
    loopback = ["127.0.0.1", "0.0.0.0", "::1"].include?(server)
    unusable_v6 = !ipv6_enabled && server.include?(":")
    earlier_duplicate = signatures[signature] != proxy["name"]
    next if name.empty? || seen[name] || loopback || unusable_v6 || earlier_duplicate

    seen[name] = true
    puts name
  end
rescue StandardError => e
  warn "mihomo-rd15: cannot list nodes: #{e.class}: #{e.message}"
  exit 1
end
