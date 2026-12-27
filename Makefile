include $(TOPDIR)/rules.mk

PKG_NAME:=mihomo-rd15
PKG_VERSION:=1.0.0
PKG_RELEASE:=12

PKG_LICENSE:=MIT
PKG_MAINTAINER:=RD15 Local

include $(INCLUDE_DIR)/package.mk

define Package/mihomo-rd15
  SECTION:=net
  CATEGORY:=Network
  TITLE:=Low-memory native Mihomo TProxy launcher for Xiaomi RD15
  DEPENDS:=+ruby +ruby-yaml +ca-bundle +curl +luci-base
  PKGARCH:=all
endef

define Package/mihomo-rd15/description
  Low-memory global Clash/Mihomo YAML launcher for Xiaomi BE3600 2.5G
  RD15. Uses native aarch64 Mihomo, TProxy/nftables and runtime-only
  dnsmasq takeover. It supports multiple subscriptions, manual node
  selection and manual connectivity checks, and does not autostart.
endef

# OpenWrt's default_postinst enables and starts every packaged init script.
# This package is intentionally opt-in: remove those links again and keep
# UCI enabled=0 after both online installation and offline image assembly.
define Package/mihomo-rd15/postinst
#!/bin/sh
if [ -n "$${IPKG_INSTROOT}" ]; then
	rm -f "$${IPKG_INSTROOT}/etc/rc.d/S99mihomo-rd15" "$${IPKG_INSTROOT}/etc/rc.d/K10mihomo-rd15"
else
	/etc/init.d/mihomo-rd15 stop >/dev/null 2>&1 || true
	/etc/init.d/mihomo-rd15 disable >/dev/null 2>&1 || true
	uci -q set mihomo_rd15.main.enabled='0'
	uci -q commit mihomo_rd15 || true
fi
exit 0
endef

define Package/mihomo-rd15/conffiles
/etc/config/mihomo_rd15
/etc/sysctl.d/99-mihomo-rd15.conf
endef

define Build/Compile
endef

define Package/mihomo-rd15/install
	$(INSTALL_DIR) $(1)/usr/bin
	$(INSTALL_BIN) ./files/usr/bin/mihomo $(1)/usr/bin/mihomo
	$(INSTALL_BIN) ./files/usr/bin/mihomo-rd15 $(1)/usr/bin/mihomo-rd15
	$(INSTALL_DIR) $(1)/etc/init.d
	$(INSTALL_BIN) ./files/etc/init.d/mihomo-rd15 $(1)/etc/init.d/mihomo-rd15
	$(INSTALL_DIR) $(1)/etc/config
	$(INSTALL_CONF) ./files/etc/config/mihomo_rd15 $(1)/etc/config/mihomo_rd15
	$(INSTALL_DIR) $(1)/etc/uci-defaults
	$(INSTALL_BIN) ./files/etc/uci-defaults/99-mihomo-rd15 $(1)/etc/uci-defaults/99-mihomo-rd15
	$(INSTALL_DIR) $(1)/etc/sysctl.d
	$(INSTALL_CONF) ./files/etc/sysctl.d/99-mihomo-rd15.conf $(1)/etc/sysctl.d/99-mihomo-rd15.conf
	$(INSTALL_DIR) $(1)/etc/mihomo-rd15
	$(INSTALL_CONF) ./files/etc/mihomo-rd15/config.yaml.example $(1)/etc/mihomo-rd15/config.yaml.example
	$(INSTALL_CONF) ./files/etc/mihomo-rd15/firewall.nft $(1)/etc/mihomo-rd15/firewall.nft
	$(INSTALL_DIR) $(1)/usr/share/mihomo-rd15
	$(INSTALL_BIN) ./files/usr/share/mihomo-rd15/prepare.rb $(1)/usr/share/mihomo-rd15/prepare.rb
	$(INSTALL_BIN) ./files/usr/share/mihomo-rd15/nodes.rb $(1)/usr/share/mihomo-rd15/nodes.rb
	$(INSTALL_DIR) $(1)/usr/share/rpcd/ucode
	$(INSTALL_DATA) ./files/usr/share/rpcd/ucode/luci.mihomo_rd15 $(1)/usr/share/rpcd/ucode/luci.mihomo_rd15
	$(INSTALL_DIR) $(1)/usr/share/rpcd/acl.d
	$(INSTALL_DATA) ./files/usr/share/rpcd/acl.d/luci-app-mihomo-rd15.json $(1)/usr/share/rpcd/acl.d/luci-app-mihomo-rd15.json
	$(INSTALL_DIR) $(1)/usr/share/luci/menu.d
	$(INSTALL_DATA) ./files/usr/share/luci/menu.d/luci-app-mihomo-rd15.json $(1)/usr/share/luci/menu.d/luci-app-mihomo-rd15.json
	$(INSTALL_DIR) $(1)/www/luci-static/resources/view/mihomo-rd15
	$(INSTALL_DATA) ./files/www/luci-static/resources/view/mihomo-rd15/main-v9.js $(1)/www/luci-static/resources/view/mihomo-rd15/main-v9.js
endef

$(eval $(call BuildPackage,mihomo-rd15))
