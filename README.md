# Xiaomi BE3600 2.5G RD15 — Mihomo TProxy for OpenWrt

A low-memory, generic Clash/Mihomo YAML launcher and LuCI application for the
Xiaomi BE3600 2.5G RD15 (IPQ5332, 256 MiB RAM, 512 MiB NAND).

The package was designed for a memory-constrained router: it keeps the native
aarch64 Mihomo core, uses router-native TProxy/nftables instead of a TUN
device, and reduces every imported subscription to a single global `MATCH`
route while retaining its proxies and policy groups.

## Features

- Native aarch64 Mihomo core; no OpenClash/Ruby wrapper stack.
- Generic Clash/Mihomo YAML import from a URL or a local file.
- Multiple named subscriptions with activate/switch and per-row delete.
- Manual node selection; choosing a node saves it immediately.
- Manual Google and YouTube connectivity checks (HTTP 204).
- Runtime-only TProxy nftables table and policy routing.
- Runtime-only dnsmasq include on `127.0.0.1#1053`; a power loss cannot leave
  persistent DNS pointed at a stopped proxy.
- Import runs in the background and stops a running core first to reduce peak
  memory. The UI polls a tiny state file and refreshes subscriptions and nodes.
- Low-memory global mode: all proxies and groups are retained, while thousands
  of inline rules are replaced by one `MATCH` rule. No GeoIP database is loaded.
- Disabled by default, no boot auto-start, and no automatic proxy start.
- Optional mutual exclusion with a separately installed Mesl package: starting
  one stops the other. Mesl itself is proprietary and is not included here.

## Important RD15 notes

- Physical RAM is 256 MiB; only about 155 MiB is available to Linux after
  Qualcomm firmware/reserved-memory carve-outs.
- The Mihomo core can use zram heavily. A clean stop restores the released
  memory. Importing or switching subscriptions must stop a running core first.
- 5G QCN6432 operation is sensitive to high throughput/thermal conditions on
  this hardware. The package preserves the OpenWrt wireless configuration and
  does not modify Wi-Fi drivers or calibration data.
- This project does not include Qualcomm/Xiaomi firmware, bootloader images,
  Mesl binaries, subscriptions or credentials. The explicitly requested
  device-specific ART/U-Boot recovery set is isolated under `recovery/`; see
  `recovery/README.md` before using it.

## Repository layout

```text
Makefile                                      OpenWrt package
files/usr/bin/mihomo-rd15                     CLI helper
files/etc/init.d/mihomo-rd15                  procd service, TProxy and DNS
files/etc/mihomo-rd15/firewall.nft            inet mihomo_rd15 nftables table
files/usr/share/mihomo-rd15/prepare.rb        YAML -> low-memory runtime
files/usr/share/mihomo-rd15/nodes.rb          subscription node list helper
files/usr/share/rpcd/ucode/luci.mihomo_rd15   LuCI/rpcd backend
files/www/luci-static/resources/view/...      LuCI view (versioned main-v9.js)
```

## Building

The OpenWrt package expects an executable aarch64 Mihomo core at:

```text
files/usr/bin/mihomo
```

This binary is intentionally ignored by Git because it is a separate upstream
project and is not part of this repository. Place a compatible upstream
aarch64 Mihomo binary there, then copy `work/mihomo-rd15` (this directory) into
an OpenWrt source tree as `package/mihomo-rd15`:

```sh
echo 'CONFIG_PACKAGE_mihomo-rd15=y' >> .config
make defconfig
make package/mihomo-rd15/compile -j"$(nproc)"
```

Dependencies: `ruby`, `ruby-yaml`, `ca-bundle`, `curl`, `luci-base` and the
usual OpenWrt `procd`, `nftables`/fw4 and dnsmasq components.

## Usage

Open LuCI and go to **Services → Mihomo RD15**.

1. Enter an optional subscription name and a Clash/Mihomo YAML subscription
   URL, then choose **拉取订阅并导入**.
2. Wait for the subscription list and node selector to refresh.
3. Select a node manually. The selection is saved immediately.
4. Click **启动**. Progress is shown below the status table.
5. Use **检查 Google / YouTube** only when a manual connectivity check is wanted.

The **删除** button on each subscription row removes that subscription. The
global clear button removes all subscriptions, node caches, Mihomo cache and
rule caches, and leaves the service stopped.

## CLI

```sh
mihomo-rd15 import /tmp/config.yaml
mihomo-rd15 test
mihomo-rd15 start
mihomo-rd15 stop
mihomo-rd15 status
mihomo-rd15 set-node 'node name'
mihomo-rd15 logs
```

Service state is in `/etc/config/mihomo_rd15`; runtime files are under
`/tmp/mihomo-rd15/`.

## Security and licensing

The LuCI backend validates imported YAML with Ruby, strips loopback and
unusable IPv6/duplicate proxy entries, and stores imported subscriptions only
under `/etc/mihomo-rd15/`. Subscription contents, node caches and credentials
are never embedded in the package.

The project code in this repository is released under the MIT License. Mihomo,
OpenWrt, LuCI, Qualcomm firmware and Mesl remain subject to their respective
upstream licenses and are not relicensed by this project.
