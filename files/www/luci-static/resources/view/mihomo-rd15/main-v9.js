'use strict';
'require view';
'require rpc';
'require ui';
'require poll';

const callStatus = rpc.declare({
	object: 'luci.mihomo_rd15',
	method: 'status',
	expect: {}
});

const callSiteCheck = rpc.declare({
	object: 'luci.mihomo_rd15',
	method: 'site_check',
	params: [ 'site' ],
	expect: {}
});

const callService = rpc.declare({
	object: 'luci.mihomo_rd15',
	method: 'service',
	params: [ 'action' ],
	expect: {}
});

const callNodes = rpc.declare({
	object: 'luci.mihomo_rd15',
	method: 'nodes',
	expect: {}
});

const callSetNode = rpc.declare({
	object: 'luci.mihomo_rd15',
	method: 'set_node',
	params: [ 'node' ],
	expect: {}
});

const callImportUrl = rpc.declare({
	object: 'luci.mihomo_rd15',
	method: 'import_url',
	params: [ 'url', 'name' ],
	expect: {}
});

const callImportFile = rpc.declare({
	object: 'luci.mihomo_rd15',
	method: 'import_file',
	params: [ 'path', 'name' ],
	expect: {}
});

const callImportStatus = rpc.declare({
	object: 'luci.mihomo_rd15',
	method: 'import_status',
	expect: {}
});

const callClearConfig = rpc.declare({
	object: 'luci.mihomo_rd15',
	method: 'clear_config',
	expect: {}
});

const callSubscriptions = rpc.declare({
	object: 'luci.mihomo_rd15',
	method: 'subscriptions',
	expect: {}
});

const callActivateSub = rpc.declare({
	object: 'luci.mihomo_rd15',
	method: 'activate_sub',
	params: [ 'id' ],
	expect: {}
});

const callDeleteSub = rpc.declare({
	object: 'luci.mihomo_rd15',
	method: 'delete_sub',
	params: [ 'id' ],
	expect: {}
});

function setText(id, text) {
	const node = document.getElementById(id);
	if (node)
		node.textContent = text;
}

function mib(kb) {
	return (kb / 1024).toFixed(1) + ' MiB';
}

return view.extend({
	load: function() {
		return Promise.all([ callStatus(), callNodes(), callSubscriptions() ]).then(function(results) {
			return { status: results[0], nodes: results[1], subscriptions: results[2] };
		});
	},

	render: function(data) {
		const self = this;
		const state = (data && data.status) || {};
		let availableNodes = [];
		let availableSubscriptions = [];

		const updateStatus = function(s) {
			state.running = s.running;
			setText('mrd15-state', s.running ? '运行中' : '已停止');
			setText('mrd15-enabled', s.enabled ? 'UCI 已启用' : 'UCI 未启用');
			setText('mrd15-autostart', s.autostart ? '开机自启' : '重启后手动启动');
			setText('mrd15-node', (!s.node || s.node == 'auto') ? '未选择（需手动选择）' : s.node);
			setText('mrd15-stack', s.running ? 'TProxy（无 TUN）' : '—');
			setText('mrd15-tproxy', s.tproxy ? 'TProxy + fw4 已启用' : '未启用');
			setText('mrd15-memory', s.running
				? `RSS ${mib(s.rss_kb || 0)} · Swap ${mib(s.swap_kb || 0)} · 线程 ${s.threads || 0}`
				: '无核心进程');
			const activeSub = availableSubscriptions.find(function(x) { return x.id == s.subscription; });
			setText('mrd15-sub-label', activeSub ? activeSub.label : '未选择订阅');
			return s;
		};

		const updateNodes = function(result) {
			const r = result || {};
			availableNodes = (r.nodes || []).slice();
			const select = document.getElementById('mrd15-node-select');
			if (!select)
				return;
			while (select.firstChild)
				select.removeChild(select.firstChild);
			select.appendChild(E('option', { 'value': '' }, '请选择节点（手动）'));
			availableNodes.forEach(function(name) {
				select.appendChild(E('option', { 'value': name }, name));
			});
			const selected = r.selected || '';
			if (selected && availableNodes.indexOf(selected) < 0)
				select.appendChild(E('option', { 'value': selected }, selected + '（已保存）'));
			select.value = selected;
			select.disabled = availableNodes.length == 0;
			setText('mrd15-node-count', availableNodes.length
				? `${availableNodes.length} 个可选节点`
				: '请先导入并启用一个订阅');
			if (r.ok === false)
				setText('mrd15-node-count', r.error || '读取节点失败');
		};

		const updateSubscriptions = function(result) {
			const r = result || {};
			availableSubscriptions = (r.subscriptions || []).slice();
			const tbody = document.getElementById('mrd15-subs-body');
			if (!tbody)
				return;
			while (tbody.firstChild)
				tbody.removeChild(tbody.firstChild);
			if (!availableSubscriptions.length) {
				tbody.appendChild(E('tr', { 'class': 'tr' }, [
					E('td', { 'class': 'td left', 'colspan': '3' }, '暂无订阅')
				]));
			}
			else {
				availableSubscriptions.forEach(function(sub) {
					tbody.appendChild(E('tr', { 'class': 'tr' }, [
						E('td', { 'class': 'td left' }, sub.label),
						E('td', { 'class': 'td left' }, sub.active ? '当前启用' : '未启用'),
						E('td', { 'class': 'td left' }, [
							E('button', {
								'class': 'btn cbi-button cbi-button-action',
								'disabled': sub.active ? 'disabled' : null,
								'click': function() { return activateSubscription(sub); }
							}, sub.active ? '已启用' : '启用'),
							' ',
							E('button', {
								'class': 'btn cbi-button cbi-button-remove',
								'click': function() { return deleteSubscription(sub); }
							}, '删除')
						])
					]));
				});
			}
			const activeSub = availableSubscriptions.find(function(x) { return x.id == r.active; });
			setText('mrd15-sub-label', activeSub ? activeSub.label : '未选择订阅');
			setText('mrd15-subs-count', `共 ${availableSubscriptions.length} 个订阅`);
		};

		const renderCheck = function(site, r) {
			const id = 'mrd15-check-' + site;
			const node = document.getElementById(id);
			if (!node)
				return;
			if (r.ok) {
				node.textContent = `通过 · HTTP ${r.http} · ${r.time_ms} ms` +
					(r.remote_ip ? ` · ${r.remote_ip}` : '');
				node.style.color = 'var(--success-color, #2e7d32)';
			}
			else {
				node.textContent = `失败 · ${r.error || '连接不可用'}`;
				node.style.color = 'var(--error-color, #c62828)';
			}
		};

		const check = function(site) {
			const id = 'mrd15-check-' + site;
			const node = document.getElementById(id);
			if (node) {
				node.textContent = '检查中…';
				node.style.color = '';
			}
			return callSiteCheck(site)
				.then(function(r) { renderCheck(site, r || {}); })
				.catch(function(e) {
					renderCheck(site, { ok: false, error: `${e}` });
				});
		};

		const setActionResult = function(text, kind) {
			const node = document.getElementById('mrd15-action-result');
			if (!node)
				return;
			node.textContent = text;
			node.style.color = kind == 'ok' ? 'var(--success-color, #2e7d32)'
				: kind == 'error' ? 'var(--error-color, #c62828)' : '';
		};

		let actionBusy = false;

		const waitForRunState = function(wantRunning, attempt) {
			return callStatus().then(function(s) {
				updateStatus(s);
				state.running = s.running;
				state.node = s.node;
				if (s.running === wantRunning) {
					setActionResult(wantRunning ? '启动成功，核心正在运行。' : '已停止。', 'ok');
					actionBusy = false;
					return s;
				}
				if ((attempt || 0) < 20) {
					window.setTimeout(function() { waitForRunState(wantRunning, (attempt || 0) + 1); }, 1000);
					return s;
				}
				setActionResult(wantRunning ? '启动超时，请查看核心日志。' : '停止超时，请稍后刷新状态。', 'error');
				actionBusy = false;
				return s;
			}).catch(function() {
				if ((attempt || 0) < 20)
					window.setTimeout(function() { waitForRunState(wantRunning, (attempt || 0) + 1); }, 1000);
				else {
					setActionResult('读取服务状态超时。', 'error');
					actionBusy = false;
				}
			});
		};

		const action = function(name) {
			if (actionBusy)
				return Promise.resolve();
			if ((name == 'start' || name == 'restart') && (!state.node || state.node == 'auto')) {
				setActionResult('请先在上方选择节点，节点会自动保存；也可以点“应用节点”后再启动。', 'error');
				return Promise.resolve();
			}
			actionBusy = true;
			setActionResult(name == 'stop' ? '正在停止核心…' : (name == 'restart' ? '正在重启核心…' : '正在启动核心，等待 TProxy 与 DNS 就绪…'), '');
			return callService(name)
				.then(function(r) {
					if (r && r.ok === false) {
						setActionResult('操作失败：' + (r.error || '未知错误'), 'error');
						actionBusy = false;
						return;
					}
					window.setTimeout(function() {
						waitForRunState(name != 'stop', 0);
					}, 800);
				})
				.catch(function(e) {
					setActionResult('操作请求失败：' + e, 'error');
					actionBusy = false;
				});
		};

		const row = function(label, id) {
			return E('tr', { 'class': 'tr' }, [
				E('td', { 'class': 'td left', 'width': '30%' }, label),
				E('td', { 'class': 'td left', 'id': id }, '…')
			]);
		};

		const checkRow = function(label, site) {
			return E('tr', { 'class': 'tr' }, [
				E('td', { 'class': 'td left' }, label),
				E('td', { 'class': 'td left', 'id': 'mrd15-check-' + site }, '未检查')
			]);
		};

		const setImportResult = function(text, kind) {
			const node = document.getElementById('mrd15-import-result');
			if (!node)
				return;
			node.textContent = text;
			node.style.color = kind == 'ok' ? 'var(--success-color, #2e7d32)'
				: kind == 'error' ? 'var(--error-color, #c62828)' : '';
		};

		let importTimer = null;

		const refreshAfterImport = function() {
			return Promise.all([
				callSubscriptions().then(updateSubscriptions),
				callNodes().then(updateNodes),
				callStatus().then(updateStatus)
			]);
		};

		const pollImportStatus = function() {
			if (importTimer) {
				window.clearTimeout(importTimer);
				importTimer = null;
			}
			return callImportStatus().then(function(s) {
				s = s || {};
				if (s.state == 'RUNNING') {
					setImportResult('后台正在下载并解析订阅，请稍候…\n' + (s.log || ''), '');
					importTimer = window.setTimeout(pollImportStatus, 3000);
					return;
				}
				if (s.state == 'OK') {
					setImportResult('导入成功，订阅列表和节点列表已刷新。请选择节点后点击“启动”。', 'ok');
					refreshAfterImport();
					return;
				}
				if (s.state == 'FAILED') {
					setImportResult('导入或预检失败：\n' + (s.log || '后台任务已退出，请查看日志。'), 'error');
					refreshAfterImport();
					return;
				}
				setImportResult('当前没有导入任务。', '');
			}).catch(function(e) {
				setImportResult('设备正在编译规则、暂时繁忙，继续等待后台任务…', '');
				importTimer = window.setTimeout(pollImportStatus, 3000);
			});
		};

		const queueImport = function(promise, input, nameInput) {
			setImportResult('正在提交后台任务…', '');
			return promise.then(function(r) {
				r = r || {};
				if (!r.ok) {
					setImportResult('导入任务启动失败：' + (r.error || '未知错误'), 'error');
					return;
				}
				if (input)
					input.value = '';
				if (nameInput)
					nameInput.value = '';
				setImportResult('后台已开始下载并解析订阅，完成后会自动刷新列表…', '');
				return pollImportStatus();
			}).catch(function(e) {
				setImportResult('导入请求失败：' + e, 'error');
			});
		};

		const doImportUrl = function() {
			const input = document.getElementById('mrd15-sub-url');
			const nameInput = document.getElementById('mrd15-sub-name');
			const url = (input && input.value || '').trim();
			const name = (nameInput && nameInput.value || '').trim();
			if (!url) {
				setImportResult('请先粘贴 Clash/Mihomo YAML 订阅链接。', 'error');
				return Promise.resolve();
			}
			return queueImport(callImportUrl(url, name), input, nameInput);
		};

		const doImportFile = function() {
			const input = document.getElementById('mrd15-local-path');
			const nameInput = document.getElementById('mrd15-sub-name');
			const path = (input && input.value || '').trim();
			const name = (nameInput && nameInput.value || '').trim();
			if (!path) {
				setImportResult('请输入路由器上的 YAML 文件路径。', 'error');
				return Promise.resolve();
			}
			return queueImport(callImportFile(path, name), input, nameInput);
		};

		const activateSubscription = function(sub) {
			setImportResult('正在切换订阅：' + sub.label + '…', '');
			return callActivateSub(sub.id).then(function(r) {
				if (!r || !r.ok) {
					setImportResult('切换订阅失败：' + ((r && r.error) || '未知错误'), 'error');
					return;
				}
				setImportResult('已切换到订阅“' + sub.label + '”，节点列表已更新，请重新选择节点。', 'ok');
				return new Promise(function(resolve) { window.setTimeout(resolve, 600); }).then(refreshAfterImport);
			}).catch(function(e) {
				setImportResult('切换订阅失败：' + e, 'error');
			});
		};

		const deleteSubscription = function(sub) {
			if (!window.confirm('确定删除订阅“' + sub.label + '”吗？此操作不可撤销。'))
				return Promise.resolve();
			setImportResult('正在删除订阅“' + sub.label + '”…', '');
			return callDeleteSub(sub.id).then(function(r) {
				if (!r || !r.ok) {
					setImportResult('删除订阅失败：' + ((r && r.error) || '未知错误'), 'error');
					return;
				}
				setImportResult(r.active
					? '当前订阅已删除，核心已停止，节点列表已清空。'
					: '订阅“' + sub.label + '”已删除。', 'ok');
				return new Promise(function(resolve) { window.setTimeout(resolve, r.active ? 1200 : 100); })
					.then(refreshAfterImport);
			}).catch(function(e) {
				setImportResult('删除订阅失败：' + e, 'error');
			});
		};

		const clearSubscription = function() {
			if (!window.confirm('确定清空全部订阅、节点缓存、规则缓存和当前配置吗？此操作不可撤销。'))
				return Promise.resolve();
			setImportResult('正在停止核心并删除订阅与缓存…', '');
			return callClearConfig().then(function(r) {
				if (!r || !r.ok) {
					setImportResult('清除失败：' + ((r && r.error) || '未知错误'), 'error');
					return;
				}
				setImportResult('已提交清除任务，订阅、节点缓存和规则缓存正在删除…', 'ok');
				window.setTimeout(function() {
					refreshAfterImport().then(function() {
						setImportResult('已清空全部订阅、节点缓存和规则缓存，服务保持停止。', 'ok');
					});
				}, 5000);
			}).catch(function(e) {
				setImportResult('清除请求失败：' + e, 'error');
			});
		};

		const applyNode = function() {
			const select = document.getElementById('mrd15-node-select');
			const node = (select && select.value) || 'auto';
			if (node == 'auto') {
				setText('mrd15-node-apply-result', '请先在下拉框中手动选择一个节点。');
				return Promise.resolve();
			}
			setText('mrd15-node-apply-result', '正在保存并应用节点…');
			return callSetNode(node).then(function(r) {
				r = r || {};
				if (r.ok) {
					state.node = r.node;
					updateStatus(state);
					setText('mrd15-node-apply-result', '节点已应用：' + r.node);
					window.setTimeout(function() {
						callStatus().then(function(s) {
							state.node = s.node;
							updateStatus(s);
						});
					}, 800);
					return;
				}
				setText('mrd15-node-apply-result', '应用失败：' + (r.error || '未知错误'));
			}).catch(function(e) {
				setText('mrd15-node-apply-result', '应用节点失败：' + e);
			});
		};

		const root = E('div', { 'class': 'cbi-map' }, [
			E('h2', {}, 'Mihomo RD15'),
			E('div', { 'class': 'cbi-map-descr' },
				'通用 Clash/Mihomo YAML、原生 aarch64 内核、路由器 TProxy/fw4 透明转发；无 TUN、无 OpenClash 依赖。'),
			E('div', { 'class': 'cbi-section' }, [
				E('h3', {}, '订阅列表'),
				E('div', { 'id': 'mrd15-subs-count', 'class': 'cbi-value-description' }, '正在读取订阅…'),
				E('table', { 'class': 'table' }, [
					E('thead', {}, E('tr', { 'class': 'tr' }, [
						E('th', { 'class': 'th left' }, '订阅名称'),
						E('th', { 'class': 'th left' }, '状态'),
						E('th', { 'class': 'th left' }, '操作')
					])),
					E('tbody', { 'id': 'mrd15-subs-body' })
				])
			]),
			E('div', { 'class': 'cbi-section' }, [
				E('h3', {}, '添加订阅 / 导入 YAML'),
				E('div', { 'class': 'cbi-map-descr' },
					'接受任意返回 Clash/Mihomo YAML 的订阅链接；不绑定服务商、不绑定订阅，固化固件不包含订阅或节点。'),
				E('div', { 'class': 'cbi-value' }, [
					E('label', { 'class': 'cbi-value-title' }, '订阅名称（可选）'),
					E('div', { 'class': 'cbi-value-field' }, [
						E('input', {
							'type': 'text', 'id': 'mrd15-sub-name', 'class': 'cbi-input-text',
							'style': 'width:100%;max-width:480px',
							'placeholder': '例如：机场 A、备用订阅', 'autocomplete': 'off'
						})
					])
				]),
				E('div', { 'class': 'cbi-value' }, [
					E('label', { 'class': 'cbi-value-title' }, '订阅 URL'),
					E('div', { 'class': 'cbi-value-field' }, [
						E('input', {
							'type': 'text', 'id': 'mrd15-sub-url', 'class': 'cbi-input-text',
							'style': 'width:100%;max-width:760px',
							'placeholder': 'https://example.com/subscription?token=...',
							'autocomplete': 'off', 'spellcheck': 'false'
						})
					])
				]),
				E('div', { 'class': 'cbi-page-actions' }, [
					E('button', {
						'class': 'btn cbi-button cbi-button-action',
						'click': function() { return doImportUrl(); }
					}, '拉取订阅并导入'),
					E('button', {
						'class': 'btn cbi-button cbi-button-remove',
						'click': function() { return clearSubscription(); }
					}, '清空全部订阅与缓存')
				]),
				E('details', { 'style': 'margin:8px 0' }, [
					E('summary', {}, '从路由器本地 YAML 文件导入'),
					E('div', { 'class': 'cbi-value' }, [
						E('label', { 'class': 'cbi-value-title' }, '本地路径'),
						E('div', { 'class': 'cbi-value-field' }, [
							E('input', {
								'type': 'text', 'id': 'mrd15-local-path', 'class': 'cbi-input-text',
								'style': 'width:100%;max-width:760px',
								'placeholder': '/tmp/clash.yaml', 'autocomplete': 'off', 'spellcheck': 'false'
							}),
							E('button', {
								'class': 'btn cbi-button cbi-button-neutral',
								'style': 'margin-left:8px',
								'click': function() { return doImportFile(); }
							}, '导入本地文件')
						])
					])
				]),
				E('div', {
					'id': 'mrd15-import-result', 'class': 'cbi-value-description',
					'style': 'white-space:pre-wrap;margin-top:8px'
				}, '尚未导入订阅。导入只会写入路由器配置目录，不会写入固件。')
			]),
			E('div', { 'class': 'cbi-section' }, [
				E('h3', {}, '选择节点'),
				E('div', { 'class': 'cbi-value' }, [
					E('label', { 'class': 'cbi-value-title' }, '代理节点'),
					E('div', { 'class': 'cbi-value-field' }, [
						E('select', {
							'id': 'mrd15-node-select', 'class': 'cbi-input-select',
							'style': 'min-width:280px;max-width:760px',
							'change': function() {
								if (this.value && this.value != 'auto' && !actionBusy)
									return applyNode();
							}
						}, [
							E('option', { 'value': '' }, '请选择节点（手动）')
						]),
						E('button', {
							'class': 'btn cbi-button cbi-button-action', 'style': 'margin-left:8px',
							'click': function() { return applyNode(); }
						}, '应用节点'),
						E('div', {
							'id': 'mrd15-node-count', 'class': 'cbi-value-description',
							'style': 'margin-top:4px'
						}, '正在读取节点…'),
						E('div', {
							'id': 'mrd15-node-apply-result', 'class': 'cbi-value-description'
						}, '')
					])
				])
			]),
			E('div', { 'class': 'cbi-section' }, [
				E('h3', {}, '运行状态'),
				E('table', { 'class': 'table' }, [
					row('核心状态', 'mrd15-state'),
					row('当前订阅', 'mrd15-sub-label'),
					row('启用/自启', 'mrd15-enabled'),
					row('启动方式', 'mrd15-autostart'),
					row('节点', 'mrd15-node'),
					row('透明代理', 'mrd15-stack'),
					row('转发规则', 'mrd15-tproxy'),
					row('内存', 'mrd15-memory')
				]),
				E('div', { 'class': 'cbi-page-actions' }, [
					E('button', {
						'class': 'btn cbi-button cbi-button-action',
						'click': function() { return action('start'); }
					}, '启动'),
					E('button', {
						'class': 'btn cbi-button cbi-button-neutral',
						'click': function() { return action('restart'); }
					}, '重启'),
					E('button', {
						'class': 'btn cbi-button cbi-button-reset',
						'click': function() { return action('stop'); }
					}, '停止')
				]),
				E('div', {
					'id': 'mrd15-action-result', 'class': 'cbi-value-description',
					'style': 'white-space:pre-wrap;margin-top:8px'
				}, '')
			]),
			E('div', { 'class': 'cbi-section' }, [
				E('h3', {}, '连接检查'),
				E('table', { 'class': 'table' }, [
					checkRow('Google（HTTPS 204）', 'google'),
					checkRow('YouTube（HTTPS 204）', 'youtube')
				]),
				E('div', { 'class': 'cbi-page-actions' }, [
					E('button', {
						'class': 'btn cbi-button cbi-button-action',
						'click': function() {
							check('google');
							check('youtube');
						}
					}, '检查 Google / YouTube'),
					E('button', {
						'class': 'btn cbi-button cbi-button-neutral',
						'click': function() {
							callStatus().then(updateStatus);
						}
					}, '刷新状态')
				])
			])
		]);

		window.setTimeout(function() {
			updateStatus(state);
			updateNodes((data && data.nodes) || {});
			updateSubscriptions((data && data.subscriptions) || {});
		}, 0);

		poll.add(function() {
			return callStatus().then(updateStatus);
		}, 5);

		return root;
	},

	handleSaveApply: null,
	handleSave: null,
	handleReset: null
});
