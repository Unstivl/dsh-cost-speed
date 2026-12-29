/**
 * Cost monitor, browser half.
 *
 * Sits in the composer dock directly under the token / cache-hit strip and
 * shows the live RMB estimate. Hovering opens the four-panel card:
 * hour (minute line chart), day (24 hourly bars with the value on top),
 * month (calendar heat grid with the amount per day, plus a multi-provider
 * subscription-quota panel). Week was folded away to keep the card compact.
 *
 * Data comes from the host half over HTTP. The client probes the direct route
 * first and falls back to the /api alias if the webserver sits behind auth.
 *
 * If the dock row is not laid out the way this deployment renders it, the pill
 * can be dragged: an Alt/Shift-drag or any drag lasting past the threshold
 * switches it to a floating position that is remembered in localStorage.
 */

window.__ModuleLoader__.load({
  id: 'dsh-cost-speed',
  factory: (require) => {
    var module = { exports: {} }
    var exports = module.exports
    Object.defineProperty(exports, Symbol.toStringTag, { value: 'Module' })

    const React = require('react')
    const ReactDOM = require('react-dom')
    const el = React.createElement

    const CSS = [
      '.dcm-row{box-sizing:border-box;width:max-content;max-width:var(--dsh-chat-content-width,748px);display:flex;justify-content:flex-end;padding:0 calc(var(--dsh-composer-side-clearance,16px) + 16px);margin-left:auto;margin-right:0;font-size:var(--dsh-content-font-size-secondary,13px);line-height:20px}',
      '.dcm-anchor{position:relative;min-width:0;display:inline-flex;font-size:var(--dsh-content-font-size-secondary,13px);line-height:20px;color:var(--dsw-alias-label-primary);font-family:-apple-system,BlinkMacSystemFont,"Segoe UI","PingFang SC","Microsoft YaHei",sans-serif}',
      '.dcm-anchor.dcm-floating{position:fixed;right:auto;bottom:auto;z-index:120}',
      '.dcm-pill{box-sizing:border-box;max-width:100%;color:var(--dsw-alias-label-tertiary);font:inherit;font-variant-numeric:tabular-nums;white-space:nowrap;background:0 0;border:none;border-radius:24px;align-items:center;gap:6px;padding:1px 8px;display:inline-flex;cursor:default;user-select:none}',
      '.dcm-pill.dcm-open{background:var(--dsw-alias-interactive-bg-hover);color:var(--dsw-alias-label-secondary)}',
      '.dcm-pill.dcm-draggable{cursor:grab}',
      '.dcm-pill.dcm-dragging{cursor:grabbing;background:var(--dsw-alias-interactive-bg-hover)}',
      '.dcm-glyph{flex:none;width:14px;height:14px;display:inline-flex;align-items:center;justify-content:center}',
      // The dock container is `justify-content:center` with a 12px gap, so any
      // change in this pill's width shifts the whole row (icon, stats, cost,
      // context meter all move). The live segment therefore reserves its space
      // permanently and only ever fills it in: the row is measured once and
      // never reflows when a stream starts or stops.
      '.dcm-liveslot{display:inline-flex;align-items:center;gap:5px;flex:none;min-width:var(--dcm-live-w,86px);justify-content:flex-start}',
      '.dcm-liveslot::before{content:"";flex:none;width:1px;height:11px;margin-right:4px;background:var(--dsw-alias-separator-primary);opacity:0;transition:opacity .12s ease}',
      '.dcm-liveslot.dcm-live-on::before{opacity:1}',
      '.dcm-live{display:inline-flex;align-items:center;gap:5px;opacity:0;transition:opacity .12s ease}',
      '.dcm-live.dcm-live-on{opacity:1}',
      '.dcm-live b{font-weight:600;color:var(--dsw-alias-state-business-primary,#6b5ce7);font-variant-numeric:tabular-nums}',
      '.dcm-live-idle{color:var(--dsw-alias-label-caption,#9aa1ac)}',
      // Tabular figures keep the digits from changing width as the number
      // ticks; the fixed slot above handles the rest.
      '.dcm-live b,.dcm-live span{font-variant-numeric:tabular-nums}',
      '.dcm-lvrows{display:flex;flex-wrap:wrap;gap:2px 14px;margin:4px 0 2px;font-variant-numeric:tabular-nums}',
      '.dcm-lv{display:flex;gap:5px;align-items:baseline}',
      '.dcm-lv i{font-style:normal;color:var(--dsw-alias-label-tertiary)}',
      '.dcm-lv b{font-weight:600;color:var(--dsw-alias-label-primary)}',
      '.dcm-lv-est b{color:var(--dsw-alias-label-secondary)}',
      '.dcm-lvsep{width:100%;height:0;border-top:.5px solid var(--dsw-alias-border-l1);margin:4px 0 0}',
      '.dcm-sep{color:var(--dsw-alias-separator-primary);margin:0 6px}',
      '.dcm-amount{font-weight:600;color:var(--dsw-alias-state-business-primary,#6b5ce7)}',
      '.dcm-pop{position:absolute;right:0;bottom:100%;padding-bottom:10px;z-index:70}',
      '.dcm-pop.dcm-flipped{bottom:auto;top:100%;padding-bottom:0;padding-top:10px}',
      '.dcm-card{box-sizing:border-box;width:430px;max-width:calc(100vw - 28px);padding:10px 12px 12px;border-radius:12px;border:.5px solid var(--dsw-alias-border-l1);background:var(--dsw-alias-bg-base,#fff);box-shadow:0 12px 32px rgba(0,0,0,.18);color:var(--dsw-alias-label-primary);font:12px/1.45 -apple-system,BlinkMacSystemFont,"Segoe UI","PingFang SC","Microsoft YaHei",sans-serif}',
      '.dcm-head{display:flex;align-items:center;justify-content:space-between;gap:8px}',
      '.dcm-title{font-weight:600;font-size:12.5px}',
      '.dcm-sub{color:var(--dsw-alias-label-tertiary);font-size:11px}',
      '.dcm-headline{margin:5px 0 2px;font-size:22px;font-weight:700;color:var(--dsw-alias-state-business-primary,#6b5ce7);letter-spacing:-.4px}',
      '.dcm-headline span{font-size:11px;font-weight:400;color:var(--dsw-alias-label-tertiary);letter-spacing:0}',
      '.dcm-tabs{display:flex;gap:3px;margin:7px 0 2px;background:var(--dsw-alias-interactive-bg-hover);border-radius:7px;padding:2px}',
      '.dcm-tab{flex:1;text-align:center;padding:3px 0;border:0;background:transparent;color:var(--dsw-alias-label-tertiary);font-size:11.5px;border-radius:5px;cursor:pointer;font-family:inherit}',
      '.dcm-tab-on{background:var(--dsw-alias-bg-base,#fff);color:var(--dsw-alias-state-business-primary,#6b5ce7);font-weight:600}',
      '.dcm-chart{position:relative;height:110px;margin:8px 0 2px;cursor:crosshair}',
      '.dcm-svg{display:block;width:100%;height:110px;overflow:visible}',
      '.dcm-grid{stroke:var(--dsw-alias-border-l1);stroke-width:1}',
      '.dcm-axis{fill:var(--dsw-alias-label-caption,#9aa1ac);font-size:9px}',
      '.dcm-brow{display:flex;align-items:stretch;height:132px}',
      '.dcm-yax{flex:none;width:38px;box-sizing:border-box;display:flex;flex-direction:column;justify-content:space-between;align-items:flex-end;padding:13px 6px 0 0;font-size:9px;line-height:9px;color:var(--dsw-alias-label-tertiary);font-variant-numeric:tabular-nums;white-space:nowrap}',
      '.dcm-bars{position:relative;flex:1 1 auto;min-width:0;display:flex;align-items:stretch;height:100%;border-bottom:1px solid var(--dsw-alias-border-l1)}',
      '.dcm-col{flex:1 1 0;min-width:0;height:100%;display:flex;flex-direction:column;align-items:center;position:relative}',
      '.dcm-vlabel{flex:none;height:13px;line-height:13px;font-size:8.5px;color:var(--dsw-alias-label-tertiary);white-space:nowrap;overflow:hidden;font-variant-numeric:tabular-nums}',
      '.dcm-vwrap{flex:1 1 auto;width:100%;min-height:0;display:flex;align-items:flex-end;justify-content:center}',
      '.dcm-vbar{width:62%;border-radius:2px 2px 0 0;background:var(--dsw-alias-state-business-primary,#6b5ce7);opacity:.88}',
      '.dcm-xrow{display:flex;margin-top:3px}',
      '.dcm-xrow.dcm-xrow-pad{padding-left:38px}',
      '.dcm-xlab{flex:1 1 0;min-width:0;text-align:center;font-size:9px;color:var(--dsw-alias-label-caption,#9aa1ac);overflow:hidden;white-space:nowrap}',
      '.dcm-calhdr{display:flex;margin-top:8px}',
      '.dcm-calhdr div{flex:1;text-align:center;font-size:10px;color:var(--dsw-alias-label-caption,#9aa1ac);padding-bottom:2px}',
      '.dcm-cal{display:flex;flex-wrap:wrap}',
      '.dcm-cell{width:14.2857%;box-sizing:border-box;padding:1px}',
      '.dcm-cellin{height:42px;border-radius:5px;padding:2px 3px;display:flex;flex-direction:column;justify-content:space-between;font-size:9px;line-height:1.1;overflow:hidden}',
      '.dcm-cellin.dcm-today{outline:1px solid var(--dsw-alias-state-business-primary,#6b5ce7)}',
      '.dcm-dnum{font-variant-numeric:tabular-nums;opacity:.85}',
      '.dcm-dcost{font-size:8.5px;font-variant-numeric:tabular-nums;text-align:right}',
      '.dcm-scale{display:flex;align-items:center;gap:5px;margin-top:6px;font-size:9.5px;color:var(--dsw-alias-label-tertiary)}',
      '.dcm-scale i{display:block;width:13px;height:9px;border-radius:2px}',
      '.dcm-tip{position:absolute;top:-6px;transform:translateX(-50%);pointer-events:none;white-space:nowrap;background:var(--dsw-alias-label-primary,#1f2328);color:var(--dsw-alias-bg-base,#fff);border-radius:6px;padding:4px 7px;font-size:11px;line-height:1.35;box-shadow:0 4px 14px rgba(0,0,0,.25);z-index:40}',
      '.dcm-tipm{display:flex;justify-content:space-between;gap:12px}',
      '.dcm-legend{display:flex;flex-wrap:wrap;gap:5px 10px;margin:5px 0 0;font-size:10.5px;color:var(--dsw-alias-label-tertiary)}',
      '.dcm-legend i{display:inline-block;width:8px;height:8px;border-radius:2px;margin-right:4px}',
      '.dcm-foot{display:flex;align-items:center;justify-content:space-between;gap:8px;margin-top:7px;padding-top:6px;border-top:1px solid var(--dsw-alias-border-l1);color:var(--dsw-alias-label-tertiary);font-size:11px}',
      '.dcm-btn{border:.5px solid var(--dsw-alias-border-l1);background:transparent;color:inherit;border-radius:6px;padding:2px 8px;font-size:11px;cursor:pointer;font-family:inherit}',
      '.dcm-btn:hover{border-color:var(--dsw-alias-state-business-primary,#6b5ce7);color:var(--dsw-alias-state-business-primary,#6b5ce7)}',
      '.dcm-area{width:100%;box-sizing:border-box;height:150px;margin-top:6px;padding:6px;border-radius:8px;border:.5px solid var(--dsw-alias-border-l1);background:var(--dsw-alias-interactive-bg-hover);color:inherit;font:11px/1.4 ui-monospace,SFMono-Regular,Menlo,Consolas,monospace;resize:vertical}',
      '.dcm-msg{margin-top:5px;font-size:11px}',
      '.dcm-err{color:var(--dsw-alias-state-error-primary,#d14343)}',
      '.dcm-ok{color:var(--dsw-alias-state-success-primary,#2f9e44)}',
      '.dcm-mrow{display:flex;align-items:center;justify-content:space-between;gap:8px;padding:1.5px 0}',
      '.dcm-mname{max-width:170px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}',
      '.dcm-bar2{position:relative;height:4px;border-radius:2px;background:var(--dsw-alias-interactive-bg-hover);overflow:hidden;flex:1;min-width:22px}',
      '.dcm-bar2 i{position:absolute;left:0;top:0;bottom:0;border-radius:2px}',
      '.dcm-details{margin-top:6px;border-top:1px solid var(--dsw-alias-border-l1);padding-top:6px}'
      ,'.dcm-pop.dcm-left{left:0;right:auto}'
      ,'.dcm-float-host{position:fixed;z-index:95;width:max-content;max-width:calc(100vw - 16px)}'
      ,'.dcm-card{max-height:calc(100vh - 120px);overflow-y:auto}'
      ,'.dcm-quota{margin-top:6px}'
      ,'.dcm-qhead{display:flex;align-items:center;gap:6px;margin-bottom:5px}'
      ,'.dcm-qtitle{font-weight:600;font-size:11.5px;flex:none}'
      ,'.dcm-qmeta{flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;color:var(--dsw-alias-label-tertiary);font-size:10px}'
      ,'.dcm-qbtn{border:.5px solid var(--dsw-alias-border-l1);background:transparent;color:var(--dsw-alias-label-secondary);border-radius:5px;padding:1px 7px;font-size:10px;cursor:pointer;font-family:inherit;flex:none}'
      ,'.dcm-qbtn:hover{border-color:var(--dsw-alias-state-business-primary,#6b5ce7);color:var(--dsw-alias-state-business-primary,#6b5ce7)}'
      ,'.dcm-qbtn:disabled{opacity:.5;cursor:default}'
      ,'.dcm-qgrid{display:grid;grid-template-columns:1fr 1fr;gap:6px}'
      ,'.dcm-qcard{box-sizing:border-box;border:.5px solid var(--dsw-alias-border-l1);border-radius:8px;padding:5px 7px;background:var(--dsw-alias-interactive-bg-hover);min-width:0}'
      ,'.dcm-qcardhead{display:flex;align-items:center;gap:5px;margin-bottom:3px;min-width:0}'
      ,'.dcm-qbadge{flex:none;width:16px;height:16px;border-radius:4px;display:inline-flex;align-items:center;justify-content:center;font-size:8px;font-weight:700;color:#fff}'
      ,'.dcm-qname{font-weight:600;font-size:10.5px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}'
      ,'.dcm-qplan{color:var(--dsw-alias-label-tertiary);font-size:9px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;flex:1;min-width:0}'
      ,'.dcm-qgear{flex:none;border:0;background:transparent;color:var(--dsw-alias-label-tertiary);font-size:9px;cursor:pointer;padding:0 2px;font-family:inherit}'
      ,'.dcm-qgear:hover{color:var(--dsw-alias-state-business-primary,#6b5ce7)}'
      ,'.dcm-qstate{font-size:10px;color:var(--dsw-alias-label-tertiary);line-height:1.4;word-break:break-word}'
      ,'.dcm-qerr{color:var(--dsw-alias-state-error-primary,#d14343)}'
      ,'.dcm-qwins{display:flex;flex-direction:column;gap:5px}'
      ,'.dcm-qwin{display:flex;flex-direction:column;gap:1px;min-width:0}'
      ,'.dcm-qwintop{display:flex;align-items:baseline;justify-content:space-between;gap:4px;line-height:1.25}'
      ,'.dcm-qwinlabel{font-size:9.5px;color:var(--dsw-alias-label-secondary);white-space:nowrap}'
      ,'.dcm-qwinrem{font-size:10px;font-weight:600;font-variant-numeric:tabular-nums;white-space:nowrap}'
      ,'.dcm-qwinsub{font-size:8.5px;color:var(--dsw-alias-label-caption,#9aa1ac);line-height:1.25;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}'
      ,'.dcm-qbars{display:flex;flex-direction:column;gap:2px;margin-top:2px}'
      ,'.dcm-pbar{position:relative;width:100%;height:7px;border-radius:4px;background:rgba(139,147,161,.22);overflow:hidden}'
      ,'.dcm-pbar-fill{height:100%;border-radius:4px;transition:width .25s ease;background:#22c55e}'
      ,'.dcm-qfill-warn{background:#f59e0b}'
      ,'.dcm-qfill-danger{background:#ef4444}'
      ,'.dcm-pbar-time{display:flex;height:4px;border-radius:3px;background:rgba(139,147,161,.16)}'
      ,'.dcm-pbar-elapsed{flex:none;height:100%;background:rgba(139,147,161,.32)}'
      ,'.dcm-pbar-remaining{flex:none;height:100%;background:#5686fe;transition:width .25s ease}'
      ,'.dcm-qcfg{margin-top:6px;padding:6px 7px;border-radius:8px;border:.5px solid var(--dsw-alias-border-l1);background:var(--dsw-alias-interactive-bg-hover)}'
      ,'.dcm-qcfglabel{font-size:10px;color:var(--dsw-alias-label-secondary);margin-bottom:4px}'
      ,'.dcm-qcfgrow{display:flex;gap:5px;align-items:center}'
      ,'.dcm-qinput{flex:1;min-width:0;box-sizing:border-box;height:24px;padding:0 6px;border-radius:5px;border:.5px solid var(--dsw-alias-border-l1);background:var(--dsw-alias-bg-base,#fff);color:var(--dsw-alias-label-primary);font:10.5px/1 -apple-system,BlinkMacSystemFont,"Segoe UI","PingFang SC","Microsoft YaHei",sans-serif}'
      ,'.dcm-qlink{color:var(--dsw-alias-state-business-primary,#6b5ce7);text-decoration:underline;font-size:10px}'
      ,'.dcm-qcode{font-family:ui-monospace,SFMono-Regular,Menlo,Consolas,monospace;font-size:11px;font-weight:600;letter-spacing:.5px}'
    ].join('\n')

    const STYLE_TAG = 'dsh-cost-speed/client.css'
    const PALETTE = ['#6b5ce7', '#2f9e44', '#e8890c', '#d14343', '#1c7ed6', '#ae3ec9', '#0ca678', '#f08c00', '#495057', '#e64980']
    const HEAT = ['#f1f0fb', '#d9d5f5', '#b9b1ec', '#988ce2', '#7a6bda', '#5f4ed0', '#4636b4']
    const MODES = ['hour', 'day', 'month', 'quota']
    const SNAPSHOT_BASES = ['/dsh-cost-speed/snapshot', '/api/dsh-cost-speed/snapshot']
    const CONFIG_BASES = ['/dsh-cost-speed/config', '/api/dsh-cost-speed/config']
    const LIVE_BASES = ['/dsh-cost-speed/live', '/api/dsh-cost-speed/live']
    const QUOTA_BASES = ['/dsh-cost-speed/quota', '/api/dsh-cost-speed/quota']
    const QUOTA_KEY_BASES = ['/dsh-cost-speed/quota/key', '/api/dsh-cost-speed/quota/key']
    const QUOTA_OD_AUTH_BASES = ['/dsh-cost-speed/quota/opendesign/auth', '/api/dsh-cost-speed/quota/opendesign/auth']
    const QUOTA_OD_POLL_BASES = ['/dsh-cost-speed/quota/opendesign/poll', '/api/dsh-cost-speed/quota/opendesign/poll']
    const POS_KEY = 'dsh-cost-speed:pos'
    const DRAG_THRESHOLD = 4

    function installCss() {
      if (typeof document === 'undefined') return () => {}
      if (document.querySelector('style[data-plugin-css="' + STYLE_TAG + '"]') !== null) return () => {}
      const tag = document.createElement('style')
      tag.dataset.plugin = 'dsh-cost-speed'
      tag.dataset.pluginCss = STYLE_TAG
      tag.textContent = CSS
      document.head.appendChild(tag)
      return () => { if (tag.parentNode !== null) tag.parentNode.removeChild(tag) }
    }

    function clampPos(p) {
      if (p === null || !Number.isFinite(p.left) || !Number.isFinite(p.top)) return null
      const vw = typeof window !== 'undefined' && window.innerWidth > 0 ? window.innerWidth : 1024
      const vh = typeof window !== 'undefined' && window.innerHeight > 0 ? window.innerHeight : 768
      const maxLeft = Math.max(8, vw - 150)
      const maxTop = Math.max(8, vh - 36)
      return {
        left: Math.min(maxLeft, Math.max(8, p.left)),
        top: Math.min(maxTop, Math.max(8, p.top))
      }
    }

    function loadPos() {
      try {
        const raw = window.localStorage.getItem(POS_KEY)
        if (raw === null) return null
        return clampPos(JSON.parse(raw))
      } catch (error) {
        return null
      }
    }

    function savePos(pos) {
      try {
        if (pos === null) window.localStorage.removeItem(POS_KEY)
        else window.localStorage.setItem(POS_KEY, JSON.stringify(pos))
      } catch (error) {
        // storage is best-effort
      }
    }

    function money(n) {
      const v = Number.isFinite(n) ? n : 0
      if (v >= 1000) return v.toFixed(0)
      if (v >= 100) return v.toFixed(1)
      if (v >= 1) return v.toFixed(2)
      if (v > 0) return v.toFixed(3)
      return '0'
    }

    function num(n) {
      const v = Number.isFinite(n) ? Math.round(n) : 0
      return String(v).replace(/\B(?=(\d{3})+(?!\d))/g, ',')
    }

    function shortName(key) {
      const parts = String(key).split('/')
      return parts.length > 1 ? parts[parts.length - 1] : String(key)
    }

    /** TPS: one decimal below 100, whole numbers above, so the pill stays put. */
    function fmtTps(v) {
      if (!Number.isFinite(v) || v < 0) return ''
      return v < 100 ? String(Math.round(v * 10) / 10) : String(Math.round(v))
    }

    /** Compact duration: 45.2s / 2m42s. */
    function fmtDur(ms) {
      if (!Number.isFinite(ms) || ms < 0) return ''
      const s = ms / 1000
      if (s < 60) return (Math.round(s * 10) / 10) + 's'
      const whole = Math.round(s)
      return Math.floor(whole / 60) + 'm' + (whole % 60) + 's'
    }

    function heatColor(value, peak) {
      const ratio = peak > 0 ? value / peak : 0
      const i = Math.min(HEAT.length - 1, Math.max(1, Math.round(ratio * (HEAT.length - 1))))
      return HEAT[i]
    }

    function heatText(value, peak) {
      return (peak > 0 ? value / peak : 0) > 0.45 ? '#fff' : 'var(--dsw-alias-label-primary,#1f2328)'
    }

    function fmtReset(ms) {
      if (!Number.isFinite(ms) || ms <= 0) return ''
      const left = ms - Date.now()
      if (left <= 0) return '即将重置'
      const minutes = Math.round(left / 60000)
      if (minutes < 60) return minutes + ' 分钟后重置'
      const hours = Math.floor(minutes / 60)
      if (hours < 24) return hours + ' 小时 ' + (minutes % 60) + ' 分后重置'
      return Math.floor(hours / 24) + ' 天 ' + (hours % 24) + ' 小时后重置'
    }

    function clockOf(ms) {
      if (!Number.isFinite(ms)) return ''
      const d = new Date(ms)
      const pad = (n) => String(n).padStart(2, '0')
      return pad(d.getHours()) + ':' + pad(d.getMinutes())
    }

    function quotaTone(usedPercent) {
      if (!Number.isFinite(usedPercent)) return '#22c55e'
      if (usedPercent >= 100) return '#ef4444'
      if (usedPercent >= 90) return '#f59e0b'
      return '#22c55e'
    }

    // Elapsed share (0..100) of the current reset window, same definition as
    // mcode-quota's timeElapsedPercent: a window that is 20h old in a 7-day
    // window reports ~12%. Null when the window length or reset time is unknown.
    function elapsedPercentOf(resetsAt, windowMs) {
      if (resetsAt === null || windowMs === null || !Number.isFinite(windowMs) || windowMs <= 0) return null
      const resets = Number(resetsAt)
      if (!Number.isFinite(resets)) return null
      const fraction = 1 - (resets - Date.now()) / windowMs
      return Math.max(0, Math.min(100, fraction * 100))
    }

    /** A single horizontal bar: fill is the share from the left. */
    function progressBar(percent, cls) {
      const pct = Number.isFinite(percent) ? Math.max(0, Math.min(100, percent)) : 0
      return el('div', { className: 'dcm-pbar', role: 'progressbar', 'aria-valuemin': 0, 'aria-valuemax': 100, 'aria-valuenow': Math.round(pct), 'aria-hidden': true },
        el('div', { className: 'dcm-pbar-fill' + (cls ? ' ' + cls : ''), style: { width: pct + '%' } }))
    }

    /** Elapsed left (neutral) / remaining right (blue): remaining comes from the right edge. */
    function timeBar(remainingPercent) {
      const rem = Number.isFinite(remainingPercent) ? Math.max(0, Math.min(100, remainingPercent)) : 100
      return el('div', { className: 'dcm-pbar dcm-pbar-time', role: 'progressbar', 'aria-valuemin': 0, 'aria-valuemax': 100, 'aria-valuenow': Math.round(rem), 'aria-hidden': true },
        el('div', { className: 'dcm-pbar-elapsed', style: { width: (100 - rem) + '%' } }),
        el('div', { className: 'dcm-pbar-remaining', style: { width: rem + '%' } }))
    }

    // Two stacked bars per window, the same reading as dsh-multi-provider-usage:
    //   top (thicker): actual quota used, colored by usage
    //   bottom (thinner): reset-time progress, elapsed left in neutral and the
    //   remaining share anchored to the right in blue
    // Thicker than that plugin's 5px/3px tracks so the small card stays readable.
    function windowBars(usedPercent, elapsedPercent) {
      const used = Number.isFinite(usedPercent) ? usedPercent : 0
      const remainingTime = Number.isFinite(elapsedPercent) ? 100 - elapsedPercent : null
      return el('div', { className: 'dcm-qbars' },
        el('div', { className: 'dcm-qbarrow' }, progressBar(used, 'dcm-qfill-' + (used >= 100 ? 'danger' : used >= 85 ? 'warn' : 'ok'))),
        remainingTime === null ? null : el('div', { className: 'dcm-qbarrow dcm-qbarrow-time' }, timeBar(remainingTime)))
    }

    const PROVIDER_META = {
      'codex': { badge: 'CX', color: '#2f9e44', tip: '读取本机 Codex 登录' },
      'opendesign': { badge: 'OD', color: '#6b5ce7', tip: 'OpenDesign 设备授权' },
      'opencode-go': { badge: 'OC', color: '#e8890c', tip: 'OpenCode Go API Key' },
      'command-code': { badge: 'CC', color: '#1c7ed6', tip: 'Command Code API Key' }
    }

    const inject = ['slots']

    function apply(ctx) {
      try {
        ctx.effect(() => installCss())
      } catch (error) {
        console.warn('[cost-speed] stylesheet install failed', error)
      }

      const slots = ctx.get('slots')
      if (slots === undefined) {
        console.warn('[cost-speed] slots service unavailable; dock row not registered')
        return
      }

      // `remember` caches the BASE route that answered, never a full URL: the
      // snapshot query string changes with the selected panel, so caching the
      // URL would pin every panel to whichever mode was probed first.
      const snapState = { base: null }
      const cfgState = { base: null }

      async function requestJson(bases, suffix, init, remember) {
        const order = remember.base !== null ? [remember.base] : []
        for (const base of bases) {
          if (order.indexOf(base) < 0) order.push(base)
        }
        for (const base of order) {
          try {
            const res = await fetch(base + suffix, init)
            if (!res.ok) continue
            const data = await res.json()
            remember.base = base
            return data
          } catch (error) {
            continue
          }
        }
        return null
      }

      function fetchSnapshot(forMode) {
        return requestJson(SNAPSHOT_BASES, '?mode=' + encodeURIComponent(forMode), { headers: { accept: 'application/json' } }, snapState)
          .then((data) => (data !== null && data.ok === true ? data : null))
      }

      // Live throughput is polled far faster than cost, so it uses its own
      // route and its own base cache: sharing snapState would let a slow cost
      // response pin the fast path to a base that a mode change invalidated.
      const liveState = { base: null }

      function fetchLive(sessionId) {
        const suffix = sessionId === undefined || sessionId === null
          ? ''
          : '?session=' + encodeURIComponent(String(sessionId))
        return requestJson(LIVE_BASES, suffix, { headers: { accept: 'application/json' } }, liveState)
          .then((data) => (data !== null && data.ok === true ? data.live : null))
      }

      function saveConfig(payload) {
        return requestJson(CONFIG_BASES, '', {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify(payload)
        }, cfgState)
      }

      const quotaState = { base: null }

      function fetchQuota(force) {
        return requestJson(QUOTA_BASES, force ? '?force=1' : '', { headers: { accept: 'application/json' } }, quotaState)
      }

      function postQuotaKey(provider, key) {
        return requestJson(QUOTA_KEY_BASES, '', {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ provider, key })
        }, quotaState)
      }

      function postOpenDesignAuth(path) {
        return requestJson(path === 'poll' ? QUOTA_OD_POLL_BASES : QUOTA_OD_AUTH_BASES, '', {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: '{}'
        }, quotaState)
      }

      function CostDock(props) {
        // The dock owner hands every row a session-scoped `sessionId`, which is
        // how the live readout targets the conversation being viewed rather
        // than whichever stream moved last.
        const sessionId = props !== null && typeof props === 'object' ? props.sessionId : undefined
        // Open on the quota view; the choice is not persisted across mounts.
        const [mode, setMode] = React.useState('quota')
        const [data, setData] = React.useState(null)
        const [live, setLive] = React.useState(null)
        const [open, setOpen] = React.useState(false)
        const [editing, setEditing] = React.useState(false)
        const [draft, setDraft] = React.useState('')
        const [msg, setMsg] = React.useState(null)
        const [hover, setHover] = React.useState(null)
        const [expanded, setExpanded] = React.useState(false)
        const [pos, setPos] = React.useState(() => loadPos())
        const [dragging, setDragging] = React.useState(false)
        const [quota, setQuota] = React.useState(null)
        const [quotaLoading, setQuotaLoading] = React.useState(false)
        const [quotaMsg, setQuotaMsg] = React.useState(null)
        const [quotaCfg, setQuotaCfg] = React.useState(null)
        const [quotaDraft, setQuotaDraft] = React.useState('')
        const [odAuth, setOdAuth] = React.useState(null)
        const modeRef = React.useRef('quota')
        const sessionRef = React.useRef(sessionId)
        const dragRef = React.useRef(null)
        const closeRef = React.useRef(null)
        const odPollRef = React.useRef(null)
        modeRef.current = mode
        sessionRef.current = sessionId

        React.useEffect(() => () => {
          if (closeRef.current !== null) window.clearTimeout(closeRef.current)
          if (odPollRef.current !== null) window.clearInterval(odPollRef.current)
        }, [])

        const refreshQuota = (force) => {
          setQuotaLoading(true)
          fetchQuota(force).then((res) => {
            if (res !== null && res.ok === true) setQuota(res)
            else setQuotaMsg({ kind: 'err', text: '额度接口不可用' })
          }).catch((error) => {
            setQuotaMsg({ kind: 'err', text: '额度读取失败：' + String(error) })
          }).finally(() => {
            setQuotaLoading(false)
          })
        }

        // Quota is only rendered inside the month tab; fetch on demand there and
        // keep it fresh with a lazy 5-minute poll (the host caches too).
        React.useEffect(() => {
          if (mode !== 'quota') return undefined
          let alive = true
          const load = (force) => {
            setQuotaLoading(true)
            fetchQuota(force).then((res) => {
              if (!alive) return
              if (res !== null && res.ok === true) { setQuota(res); setQuotaMsg(null) }
              else setQuotaMsg({ kind: 'err', text: '额度接口不可用' })
            }).catch((error) => {
              if (alive) setQuotaMsg({ kind: 'err', text: '额度读取失败：' + String(error) })
            }).finally(() => { if (alive) setQuotaLoading(false) })
          }
          load(false)
          const handle = window.setInterval(() => load(false), 300000)
          return () => { alive = false; window.clearInterval(handle) }
        }, [mode])

        // Keep a floating pill inside the viewport when the window is resized.
        React.useEffect(() => {
          if (typeof window === 'undefined') return undefined
          const onResize = () => {
            setPos((current) => {
              if (current === null) return null
              const next = clampPos(current)
              savePos(next)
              return next
            })
          }
          window.addEventListener('resize', onResize)
          return () => window.removeEventListener('resize', onResize)
        }, [])

        React.useEffect(() => {
          if (mode === 'quota') return undefined
          let alive = true
          const pull = () => {
            fetchSnapshot(modeRef.current).then((res) => {
              if (alive && res !== null) setData(res)
            })
          }
          pull()
          // Browser timers, not ctx.interval: this half runs in the page, where
          // the Cordis timer service is not mounted.
          const period = mode === 'hour' || mode === 'day' ? 15000 : 120000
          const handle = window.setInterval(pull, period)
          return () => { alive = false; window.clearInterval(handle) }
        }, [mode])

        // Live throughput ticks far faster than cost: 500 ms while a stream is
        // running (so the number visibly moves), 2 s when idle, where it only
        // needs to notice that the next generation has started.
        React.useEffect(() => {
          let alive = true
          let handle = null
          let cancelled = false
          const tick = () => {
            fetchLive(sessionRef.current).then((res) => {
              if (!alive) return
              if (res !== null) setLive(res)
              if (cancelled) return
              const fast = res !== null && res.generating === true
              handle = window.setTimeout(tick, fast ? 500 : 2000)
            })
          }
          tick()
          return () => {
            alive = false
            cancelled = true
            if (handle !== null) window.clearTimeout(handle)
          }
        }, [])

        // Dragging is tracked on window: once the pill crosses the threshold it
        // leaves the dock and re-renders inside a body portal, which would drop
        // element-level pointer capture mid-gesture.
        function onPointerDown(event) {
          if (event.button !== 0) return
          const box = event.currentTarget.getBoundingClientRect()
          if (dragRef.current !== null) return
          dragRef.current = {
            pointerId: event.pointerId,
            startX: event.clientX,
            startY: event.clientY,
            originLeft: box.left,
            originTop: box.top,
            moved: false
          }
          const move = (ev) => {
            const drag = dragRef.current
            if (drag === null || drag.pointerId !== ev.pointerId) return
            const dx = ev.clientX - drag.startX
            const dy = ev.clientY - drag.startY
            if (!drag.moved && Math.abs(dx) + Math.abs(dy) < DRAG_THRESHOLD) return
            drag.moved = true
            setDragging(true)
            setPos(clampPos({ left: drag.originLeft + dx, top: drag.originTop + dy }))
          }
          const up = (ev) => {
            const drag = dragRef.current
            if (drag === null || drag.pointerId !== ev.pointerId) return
            dragRef.current = null
            window.removeEventListener('pointermove', move)
            window.removeEventListener('pointerup', up)
            window.removeEventListener('pointercancel', up)
            setDragging(false)
            if (drag.moved) {
              setPos((current) => { const next = clampPos(current); savePos(next); return next })
              setOpen(false)
            }
          }
          window.addEventListener('pointermove', move)
          window.addEventListener('pointerup', up)
          window.addEventListener('pointercancel', up)
        }


        // A tab switch triggers a new fetch, but the previous payload is still
        // in state. Rendering it would draw the wrong chart for a frame, since
        // each mode returns its own bucket count — so only trust a payload whose
        // own `mode` matches the selected tab.
        const src = data !== null && data.mode === mode ? data : null
        const buckets = src !== null && Array.isArray(src.buckets) ? src.buckets : []
        const peak = src !== null && Number.isFinite(src.peak) ? src.peak : 0
        const total = src !== null && Number.isFinite(src.cost) ? src.cost : 0
        const tokens = src !== null && Number.isFinite(src.tokens) ? src.tokens : 0
        const requests = src !== null && Number.isFinite(src.requests) ? src.requests : 0

        const byModel = new Map()
        if (src !== null && Array.isArray(src.models)) {
          for (const m of src.models) byModel.set(m.key, m)
        }
        const ranking = Array.from(byModel.entries()).sort((a, b) => b[1].cost - a[1].cost).slice(0, 4)
        const colorOf = new Map()
        ranking.forEach((entry, i) => colorOf.set(entry[0], PALETTE[i % PALETTE.length]))

        // Live throughput, from the fast /live route. Every figure the density
        // estimator feeds is marked with `~` until the official usage chunk for
        // that step has arrived, at which point `live.exact` is true and the
        // same numbers are exact — the readout itself carries the difference.
        const lv = live !== null && typeof live === 'object' ? live : null
        const lvExact = lv !== null && lv.exact === true
        const lvGenerating = lv !== null && lv.generating === true
        const lvRate = lv !== null && Number.isFinite(lv.tokensPerSecond) ? lv.tokensPerSecond : null
        const lvAvg = lv !== null && Number.isFinite(lv.averageTokensPerSecond) ? lv.averageTokensPerSecond : null
        // Settled rate: measured over the decode span of the finished step, so
        // it stays put while the model is idle. 未结算时才退回进行中的平均值。
        const lvSettledRate = lv !== null && Number.isFinite(lv.settledRate) ? lv.settledRate : null
        const lvCtxRate = lv !== null && Number.isFinite(lv.contextTokensPerSecond) ? lv.contextTokensPerSecond : null
        const lvCtxTokens = lv !== null && Number.isFinite(lv.contextTokens)
          ? lv.contextTokens
          : (lv !== null && Number.isFinite(lv.inputTokens)
            ? lv.inputTokens + (lv.cacheReadTokens || 0) + (lv.cacheWriteTokens || 0)
            : null)
        const lvGenMs = lv !== null && Number.isFinite(lv.generationMs) ? lv.generationMs : null
        const lvSinceSettle = lv !== null && Number.isFinite(lv.sinceSettleMs) ? lv.sinceSettleMs : null
        const lvOut = lv !== null && Number.isFinite(lv.outputTokens) ? lv.outputTokens : null
        const lvTtft = lv !== null && Number.isFinite(lv.firstTokenDelayMs) ? lv.firstTokenDelayMs : null
        const lvStall = lv !== null && Number.isFinite(lv.stallMs) ? lv.stallMs : 0
        const lvElapsed = lv !== null && Number.isFinite(lv.elapsedMs) ? lv.elapsedMs : null
        const tilde = lvExact ? '' : '~'
        // 生成中显示滑窗实时速度；已结算显示冻结的解码速度（不再随空闲时间衰减），
        // 两者都没算出来时才退回进行中的平均值。
        const lvRateLive = lvGenerating ? lvRate : (lvSettledRate !== null ? lvSettledRate : lvAvg)
        const lvOn = lvRateLive !== null && Number.isFinite(lvRateLive) && lvRateLive > 0

        const tabBar = el('div', { className: 'dcm-tabs' },
          MODES.map((id) => el('button', {
            key: id,
            className: 'dcm-tab' + (mode === id ? ' dcm-tab-on' : ''),
            onClick: () => { setMode(id); setHover(null) }
          }, id === 'hour' ? '小时' : id === 'day' ? '日' : id === 'month' ? '月' : '额度')))

        function tipBox() {
          if (hover === null || buckets[hover.idx] === undefined) return null
          const b = buckets[hover.idx]
          const rows = Array.isArray(b.models) ? b.models.slice(0, 4).map((m, i) =>
            el('div', { className: 'dcm-tipm', key: String(i) },
              el('span', null, shortName(m.key)),
              el('span', null, '¥' + money(m.cost)))) : null
          return el('div', {
            className: 'dcm-tip',
            style: { left: String(Math.min(Math.max(hover.left, 90), 340)) + 'px' }
          },
            el('div', { style: { fontWeight: 600 } }, (b.label || '') + '　¥' + money(b.cost)),
            el('div', null, num(b.tokens) + ' tokens · ' + String(b.requests) + ' 次'),
            rows)
        }

        function svgChart() {
          const W = 396
          const H = 110
          const padL = 32
          const plotW = W - padL - 4
          const plotH = H - 13 - 6
          const max = peak > 0 ? peak : 1
          const n = buckets.length
          const xAt = (i) => padL + (n > 1 ? (i / (n - 1)) * plotW : plotW / 2)
          const yAt = (v) => 6 + plotH - (v / max) * plotH
          const pts = buckets.map((b, i) => xAt(i).toFixed(1) + ',' + yAt(b.cost).toFixed(1))
          const baseY = (6 + plotH).toFixed(1)
          const area = pts.length > 0
            ? padL.toFixed(1) + ',' + baseY + ' ' + pts.join(' ') + ' ' + (padL + plotW).toFixed(1) + ',' + baseY
            : ''
          const children = []
          const fracs = [0, 0.5, 1]
          for (let i = 0; i < fracs.length; i += 1) {
            const y = (6 + plotH - fracs[i] * plotH).toFixed(1)
            children.push(el('line', { key: 'g' + String(i), className: 'dcm-grid', x1: String(padL), x2: String(padL + plotW), y1: y, y2: y }))
            children.push(el('text', { key: 'y' + String(i), className: 'dcm-axis', x: String(padL - 4), y: (Number(y) + 3).toFixed(1), textAnchor: 'end' }, '¥' + money(max * fracs[i])))
          }
          children.push(el('polygon', { key: 'area', points: area, fill: 'var(--dsw-alias-state-business-primary,#6b5ce7)', opacity: 0.13 }))
          children.push(el('polyline', { key: 'line', points: pts.join(' '), fill: 'none', stroke: 'var(--dsw-alias-state-business-primary,#6b5ce7)', strokeWidth: 1.6, strokeLinejoin: 'round', strokeLinecap: 'round' }))
          if (n > 0) {
            children.push(el('text', { key: 'x0', className: 'dcm-axis', x: String(padL), y: String(H - 2), textAnchor: 'start' }, buckets[0].label || ''))
            children.push(el('text', { key: 'xn', className: 'dcm-axis', x: String(padL + plotW), y: String(H - 2), textAnchor: 'end' }, buckets[n - 1].label || ''))
          }
          if (hover !== null && buckets[hover.idx] !== undefined) {
            const b = buckets[hover.idx]
            const cx = xAt(hover.idx).toFixed(1)
            children.push(el('line', { key: 'cross', className: 'dcm-grid', stroke: 'var(--dsw-alias-state-business-primary,#6b5ce7)', strokeDasharray: '3 3', x1: cx, x2: cx, y1: '6', y2: String(6 + plotH) }))
            children.push(el('circle', { key: 'dot', cx: cx, cy: yAt(b.cost).toFixed(1), r: 2.6, fill: 'var(--dsw-alias-state-business-primary,#6b5ce7)' }))
          }
          return el('div', {
            className: 'dcm-chart',
            onMouseMove: (event) => {
              const box = event.currentTarget.getBoundingClientRect()
              if (box.width <= 0 || n === 0) return
              const ratio = (event.clientX - box.left) / box.width
              setHover({ idx: Math.min(n - 1, Math.max(0, Math.round(ratio * (n - 1)))), left: event.clientX - box.left })
            },
            onMouseLeave: () => setHover(null)
          },
            el('svg', { className: 'dcm-svg', viewBox: '0 0 ' + W + ' ' + H, preserveAspectRatio: 'none' }, children),
            tipBox())
        }

        function barChart() {
          // 24 hourly bars are ~17px wide and a "¥46.58" label is ~30px, so the
          // top labels collide into an unreadable smear. When the bars are that
          // dense, drop the per-bar labels and read height off a y axis
          // instead; hover still reports the exact value. 7 weekday bars have
          // room, so they keep their labels.
          const dense = buckets.length > 8
          const stride = buckets.length > 20 ? 2 : 1
          const cols = buckets.map((b, i) => {
            const h = peak > 0 ? Math.max(b.cost > 0 ? 2 : 0, (b.cost / peak) * 100) : 0
            const isHover = hover !== null && hover.idx === i
            // The value label occupies its own fixed 13px row; the bar grows
            // inside the remaining space, so a 100% bar can never push its own
            // label out of the chart.
            return el('div', { className: 'dcm-col', key: String(i) },
              el('div', { className: 'dcm-vlabel' }, !dense && b.cost > 0 ? '¥' + money(b.cost) : ''),
              el('div', { className: 'dcm-vwrap' },
                el('div', { className: 'dcm-vbar', style: { height: String(h) + '%', opacity: isHover ? 1 : 0.88 } })))
          })
          const xLabels = el('div', { className: 'dcm-xrow' + (dense ? ' dcm-xrow-pad' : '') },
            buckets.map((b, i) => el('div', { className: 'dcm-xlab', key: String(i) },
              i % stride === 0 ? (b.short || b.label || '') : '')))
          const bars = el('div', {
            className: 'dcm-bars',
            onMouseMove: (event) => {
              const box = event.currentTarget.getBoundingClientRect()
              if (box.width <= 0 || buckets.length === 0) return
              const ratio = (event.clientX - box.left) / box.width
              setHover({ idx: Math.min(buckets.length - 1, Math.max(0, Math.floor(ratio * buckets.length))), left: event.clientX - box.left })
            },
            onMouseLeave: () => setHover(null)
          }, cols, tipBox())
          const yAxis = !dense ? null : el('div', { className: 'dcm-yax' },
            el('div', null, '¥' + money(peak)),
            el('div', null, '¥' + money(peak / 2)),
            el('div', null, '¥0'))
          return el('div', { className: 'dcm-chart', style: { height: 'auto' } },
            el('div', { className: 'dcm-brow' }, yAxis, bars), xLabels)
        }

        function calendar() {
          const cells = src !== null && Array.isArray(src.calendar) ? src.calendar : []
          const maxDay = src !== null && Number.isFinite(src.calendarPeak) ? src.calendarPeak : 0
          const head = el('div', { className: 'dcm-calhdr' },
            ['一', '二', '三', '四', '五', '六', '日'].map((d, i) => el('div', { key: String(i) }, d)))
          const cellNodes = cells.map((c, i) => {
            const filled = c.day > 0 && c.cost > 0
            return el('div', { className: 'dcm-cell', key: String(i) },
              el('div', {
                className: 'dcm-cellin' + (c.today === true ? ' dcm-today' : ''),
                style: {
                  background: filled ? heatColor(c.cost, maxDay) : 'transparent',
                  color: filled ? heatText(c.cost, maxDay) : 'var(--dsw-alias-label-caption,#9aa1ac)'
                }
              },
                el('div', { className: 'dcm-dnum' }, c.day > 0 ? String(c.day) : ''),
                filled ? el('div', { className: 'dcm-dcost' }, money(c.cost)) : null))
          })
          const scale = el('div', { className: 'dcm-scale' },
            el('span', null, '低'),
            HEAT.slice(1).map((c, i) => el('i', { key: String(i), style: { background: c } })),
            el('span', null, '高'),
            el('span', { style: { marginLeft: '6px' } }, '本月 ¥' + money(total)))
          return el('div', { style: { marginTop: '4px' } },
            head,
            el('div', { className: 'dcm-cal' }, cellNodes),
            scale)
        }

        function modelDetails() {
          if (!expanded) return null
          const all = Array.from(byModel.entries()).sort((a, b) => b[1].cost - a[1].cost || b[1].tokens - a[1].tokens)
          const rows = all.map((entry, i) => el('div', { className: 'dcm-mrow', key: String(i) },
            el('span', { className: 'dcm-mname', title: entry[0] }, shortName(entry[0])),
            el('div', { className: 'dcm-bar2' },
              el('i', { style: { width: String(total > 0 ? (entry[1].cost / total) * 100 : 0) + '%', background: colorOf.get(entry[0]) || PALETTE[PALETTE.length - 1] } })),
            el('span', null, '¥' + money(entry[1].cost)),
            el('span', { className: 'dcm-sub' }, num(entry[1].tokens))))
          const warn = src !== null && Array.isArray(src.unpricedTokens) && src.unpricedTokens.length > 0
            ? el('div', { className: 'dcm-msg dcm-err' },
              '未计价（只算 token）：' + src.unpricedTokens.map((u) => shortName(u.key) + ' ' + num(u.tokens)).join('；'))
            : null
          return el('div', { className: 'dcm-details' }, rows, warn)
        }

        const editingPanel = !editing ? null : el('div', null,
          el('div', { className: 'dcm-sub', style: { marginTop: '6px' } }, '定价策略 JSON（元 / 百万 tokens；hours 为 24 小时倍率，可做峰谷价；0 = 未计价）'),
          el('textarea', {
            className: 'dcm-area',
            spellCheck: false,
            value: draft,
            onChange: (event) => { setDraft(event.target.value); setMsg(null) }
          }),
          el('div', { style: { display: 'flex', gap: '6px', marginTop: '6px' } },
            el('button', {
              className: 'dcm-btn',
              onClick: () => {
                let parsed = null
                try {
                  parsed = JSON.parse(draft)
                } catch (error) {
                  setMsg({ kind: 'err', text: 'JSON 解析失败：' + String(error && error.message ? error.message : error) })
                  return
                }
                saveConfig(parsed).then((res) => {
                  if (res !== null && res.ok === true) setMsg({ kind: 'ok', text: '已应用 ' + String(res.rules) + ' 条规则' })
                  else setMsg({ kind: 'err', text: '被拒绝：' + String(res !== null && res.error ? res.error : '未知错误') })
                }).catch((error) => setMsg({ kind: 'err', text: '应用失败：' + String(error) }))
              }
            }, '应用'),
            el('button', { className: 'dcm-btn', onClick: () => { setEditing(false); setMsg(null) } }, '收起')),
          msg === null ? null : el('div', { className: 'dcm-msg ' + (msg.kind === 'ok' ? 'dcm-ok' : 'dcm-err') }, msg.text))

        const rangeLabel = src !== null && typeof src.rangeLabel === 'string' ? src.rangeLabel : ''
        const spanLabel = src !== null && typeof src.spanLabel === 'string' ? src.spanLabel : ''
        const modeLabel = mode === 'hour' ? '小时' : mode === 'day' ? '日' : mode === 'month' ? '月' : '额度'

        function stopOdPoll() {
          if (odPollRef.current !== null) { window.clearInterval(odPollRef.current); odPollRef.current = null }
        }

        function pollOpenDesign() {
          postOpenDesignAuth('poll').then((res) => {
            if (res === null) return
            if (res.status === 'approved') {
              stopOdPoll(); setOdAuth(null); setQuotaMsg({ kind: 'ok', text: 'OpenDesign 已连接' }); refreshQuota(true)
            } else if (res.status === 'expired' || res.status === 'rejected') {
              stopOdPoll(); setOdAuth(null); setQuotaMsg({ kind: 'err', text: res.error || (res.status === 'expired' ? '授权已过期，请重新连接' : '授权被拒绝') })
            } else if (res.status === 'idle') {
              stopOdPoll(); setOdAuth(null)
            }
          }).catch(() => {})
        }

        function startOpenDesign() {
          stopOdPoll()
          postOpenDesignAuth('auth').then((res) => {
            if (res !== null && res.ok === true) {
              setOdAuth({ userCode: res.userCode, activationUrl: res.activationUrl, expiresAt: res.expiresAt, status: 'pending' })
              setQuotaMsg({ kind: 'ok', text: '已生成 OpenDesign 授权码，请在浏览器确认' })
              const every = Math.max(2, Number(res.pollIntervalSeconds) || 2) * 1000
              odPollRef.current = window.setInterval(pollOpenDesign, every)
            } else {
              setQuotaMsg({ kind: 'err', text: (res !== null && res.error) || '无法发起 OpenDesign 授权' })
            }
          }).catch((error) => setQuotaMsg({ kind: 'err', text: '无法发起 OpenDesign 授权：' + String(error) }))
        }

        function saveQuotaKey(provider, key) {
          setQuotaMsg(null)
          postQuotaKey(provider, key).then((res) => {
            if (res !== null && res.ok === true) {
              setQuotaCfg(null); setQuotaDraft('')
              setQuotaMsg({ kind: 'ok', text: '已保存 ' + provider + ' 凭据' })
              refreshQuota(true)
            } else {
              setQuotaMsg({ kind: 'err', text: (res !== null && res.error) || '保存失败' })
            }
          }).catch((error) => setQuotaMsg({ kind: 'err', text: '保存失败：' + String(error) }))
        }

        /**
         * Live throughput block for the card.
         *
         * Shows nothing at all before the first stream, so a fresh install does
         * not display a row of dashes. Once a stream has run, the settlement
         * (rate, output, TTFT) persists as the baseline until the next one
         * starts — the same behaviour the standalone plugin had, and the reason
         * the numbers stay readable when the model is idle.
         */
        function livePanel() {
          if (lv === null) return null
          const rows = []
          if (lvGenerating && lvRate !== null) {
            rows.push(el('div', { className: 'dcm-lv', key: 'rate' },
              el('i', null, '实时速度'), el('b', null, tilde + fmtTps(lvRate) + ' tok/s')))
          }
          // 结算后给出解码速度（按实际生成时长算，输出 token / 解码秒数），
          // 与"整步平均"分开显示，免得把首字延迟和工具调用等待混进速度里。
          if (!lvGenerating && lvSettledRate !== null) {
            rows.push(el('div', { className: 'dcm-lv', key: 'settled' },
              el('i', null, lvExact ? '解码速度' : '解码速度(估)'),
              el('b', null, tilde + fmtTps(lvSettledRate) + ' tok/s' +
                (lvGenMs !== null ? '　·　' + fmtDur(lvGenMs) : ''))))
          }
          if (lvAvg !== null && lvAvg > 0 && (lvGenerating || lvSettledRate === null)) {
            rows.push(el('div', { className: 'dcm-lv', key: 'avg' },
              el('i', null, lvGenerating ? '平均速度' : '整步平均'),
              el('b', null, tilde + fmtTps(lvAvg) + ' tok/s')))
          }
          // 整步吞吐：输出 + 输入 + 缓存（含缓存命中）÷ 解码时长。缓存命中的
          // 百万级上下文不进"生成速度"，却确实占用一次调用的上下文。
          if (!lvGenerating && lvCtxRate !== null && lvCtxTokens !== null) {
            rows.push(el('div', { className: 'dcm-lv', key: 'ctx' },
              el('i', null, '含缓存吞吐'),
              el('b', null, fmtTps(lvCtxRate) + ' tok/s　·　' + num(lvCtxTokens) + ' token')))
          }
          if (lvOut !== null && lvOut > 0) {
            rows.push(el('div', { className: 'dcm-lv', key: 'out' },
              el('i', null, lvGenerating ? '实时输出' : '输出'),
              el('b', null, tilde + num(lvOut) + ' token')))
          }
          // TTFB: while the first token has not landed it is the running wait,
          // which is the number that tells you the model is drowning.
          if (lvTtft !== null) {
            rows.push(el('div', { className: 'dcm-lv', key: 'ttft' },
              el('i', null, '首字延迟'), el('b', null, fmtDur(lvTtft))))
          }
          if (lvGenerating && lvStall >= 300) {
            rows.push(el('div', { className: 'dcm-lv', key: 'stall' },
              el('i', null, '已停顿'), el('b', null, fmtDur(lvStall))))
          }
          if (rows.length === 0) return null
          return el('div', null,
            el('div', { className: 'dcm-lvrows' }, rows),
            lvGenerating && !lvExact
              ? el('div', { className: 'dcm-sub', style: { marginTop: '2px' } }, '~ 为估算值，官方 usage 到达后自动校正为精确值')
              : null,
            !lvGenerating && lvSinceSettle !== null && lvSinceSettle > 3000
              ? el('div', { className: 'dcm-sub', style: { marginTop: '2px' } }, '上次生成 ' + fmtDur(lvSinceSettle) + ' 前结束，以下为已冻结的结算值')
              : null,
            el('div', { className: 'dcm-lvsep' }))
        }

        const legend = ranking.length === 0 ? null : el('div', { className: 'dcm-legend' },
          ranking.map((entry, i) => el('span', { key: String(i) },
            el('i', { style: { background: PALETTE[i % PALETTE.length] } }),
            shortName(entry[0]) + ' ¥' + money(entry[1].cost))))

        const body = mode === 'quota' ? null : (mode === 'hour' ? svgChart() : (mode === 'month' ? calendar() : barChart()))

        // ── multi-provider subscription quota (rendered inside the month tab) ──
        function quotaConfigForm(providerId) {
          const meta = PROVIDER_META[providerId] || { badge: providerId.slice(0, 2).toUpperCase(), color: '#6b5ce7', tip: '' }
          if (providerId === 'codex') {
            return el('div', { className: 'dcm-qcfg', key: 'cfg-codex' },
              el('div', { className: 'dcm-qcfglabel' }, 'Codex 额度读取本机 ~/.minimax/codex-auth.json 或 ~/.codex/auth.json，无需在这里填写。'),
              el('button', { className: 'dcm-qbtn', onClick: () => setQuotaCfg(null) }, '知道了'))
          }
          if (providerId === 'opendesign') {
            return el('div', { className: 'dcm-qcfg', key: 'cfg-od' },
              el('div', { className: 'dcm-qcfglabel' }, odAuth !== null
                ? '授权码（在浏览器打开下方链接并确认）：'
                : 'OpenDesign 使用设备授权，无需复制密钥。'),
              odAuth !== null
                ? el('div', null,
                  el('div', { className: 'dcm-qcode' }, odAuth.userCode),
                  el('div', { style: { marginTop: '4px' } },
                    el('a', { className: 'dcm-qlink', href: odAuth.activationUrl, target: '_blank', rel: 'noopener noreferrer' }, '打开 OpenDesign 授权页')),
                  el('div', { className: 'dcm-qcfglabel', style: { marginTop: '4px' } }, '等待授权…'),
                  el('div', { style: { display: 'flex', gap: '5px', marginTop: '4px' } },
                    el('button', { className: 'dcm-qbtn', onClick: pollOpenDesign }, '立即检查'),
                    el('button', { className: 'dcm-qbtn', onClick: () => { stopOdPoll(); setOdAuth(null); setQuotaCfg(null) } }, '取消')))
                : el('div', { style: { display: 'flex', gap: '5px', marginTop: '4px' } },
                  el('button', { className: 'dcm-qbtn', onClick: startOpenDesign }, '生成授权码'),
                  el('button', { className: 'dcm-qbtn', onClick: () => setQuotaCfg(null) }, '关闭')))
          }
          const label = providerId === 'opencode-go' ? 'OpenCode Go API Key' : 'Command Code API Key'
          return el('div', { className: 'dcm-qcfg', key: 'cfg-' + providerId },
            el('div', { className: 'dcm-qcfglabel' }, label + '（只保存在本机 ~/.dsh/cost-monitor/quota.json；留空保存即清除）'),
            el('div', { className: 'dcm-qcfgrow' },
              el('input', {
                className: 'dcm-qinput', type: 'password', autoComplete: 'off', spellCheck: false,
                placeholder: '粘贴 ' + label,
                value: quotaDraft,
                onChange: (event) => setQuotaDraft(event.target.value)
              }),
              el('button', { className: 'dcm-qbtn', onClick: () => saveQuotaKey(providerId, quotaDraft) }, '保存'),
              el('button', { className: 'dcm-qbtn', onClick: () => { setQuotaCfg(null); setQuotaDraft(''); setQuotaMsg(null) } }, '取消')))
        }

        function quotaPanel() {
          if (mode !== 'quota') return null
          const list = quota !== null && Array.isArray(quota.providers) ? quota.providers : []
          const meta = quota !== null && quota.cached === true ? '缓存' : ''
          const updated = quota !== null && Number.isFinite(quota.fetchedAt) ? '更新于 ' + clockOf(quota.fetchedAt) : ''
          const head = el('div', { className: 'dcm-qhead' },
            el('span', { className: 'dcm-qmeta' }, quotaLoading ? '刷新中…' : [updated, meta].filter(Boolean).join(' · ')),
            el('button', { className: 'dcm-qbtn', disabled: quotaLoading, onClick: () => refreshQuota(true) }, '刷新'))
          if (quota === null && quotaLoading) {
            return el('div', { className: 'dcm-quota' }, head, el('div', { className: 'dcm-qstate' }, '读取中…'))
          }
          if (list.length === 0) {
            return el('div', { className: 'dcm-quota' }, head, el('div', { className: 'dcm-qstate' }, '暂无额度数据'))
          }
          const cards = list.map((provider) => {
            const id = String(provider.id)
            const m = PROVIDER_META[id] || { badge: id.slice(0, 2).toUpperCase(), color: '#6b5ce7', tip: '' }
            const ready = provider.status === 'ready'
            const windows = ready && Array.isArray(provider.windows) ? provider.windows : []
            const statusText = provider.status === 'needs-key' ? '未配置 Key'
              : provider.status === 'needs-auth' ? '需要重新授权'
              : provider.status === 'inactive' ? '未订阅'
              : provider.status === 'error' ? '读取失败'
              : ''
            const plan = [provider.planName || '', provider.account || ''].filter(Boolean).join(' · ')
            const winNodes = windows.map((w, wi) => {
              const used = Number.isFinite(w.usedPercent) ? Math.max(0, Math.min(100, w.usedPercent)) : 0
              const rem = Number.isFinite(w.remainingPercent) ? Math.max(0, Math.min(100, w.remainingPercent)) : 100 - used
              const reset = fmtReset(w.resetsAt)
              const elapsed = elapsedPercentOf(w.resetsAt, w.windowMs)
              const usageText = w.used !== null && w.cap !== null && w.cap > 0 ? money(w.used) + '/' + money(w.cap) : ''
              const sub = ['剩 ' + Math.round(rem) + '%', usageText, reset].filter(Boolean).join(' · ')
              return el('div', { className: 'dcm-qwin', key: String(wi) },
                el('div', { className: 'dcm-qwintop' },
                  el('span', { className: 'dcm-qwinlabel' }, String(w.label || '窗口')),
                  el('span', { className: 'dcm-qwinrem', style: { color: quotaTone(used) }, title: '已用 ' + used.toFixed(1) + '%' }, '已用 ' + Math.round(used) + '%')),
                sub === '' ? null : el('div', { className: 'dcm-qwinsub' }, sub),
                windowBars(used, elapsed))
            })
            let stateNode = null
            if (!ready) {
              stateNode = el('div', { className: 'dcm-qstate' + (provider.status === 'error' ? ' dcm-qerr' : '') },
                provider.error || statusText || '不可用')
            } else if (windows.length === 0) {
              stateNode = el('div', { className: 'dcm-qstate' }, provider.balanceText || '没有额度窗口')
            }
            const extra = ready && provider.balanceText && windows.length > 0
              ? el('div', { className: 'dcm-qstate' }, provider.balanceText) : null
            return el('div', { className: 'dcm-qcard', key: id },
              el('div', { className: 'dcm-qcardhead' },
                el('span', { className: 'dcm-qbadge', style: { background: m.color } }, m.badge),
                el('span', { className: 'dcm-qname', title: id }, provider.name || id),
                el('span', { className: 'dcm-qplan', title: plan }, plan),
                el('button', { className: 'dcm-qgear', title: m.tip, onClick: () => { setQuotaCfg(quotaCfg === id ? null : id); setQuotaDraft(''); setQuotaMsg(null) } }, '设置')),
              winNodes,
              stateNode,
              extra,
              quotaCfg === id ? quotaConfigForm(id) : null)
          })
          const msgNode = quotaMsg === null ? null : el('div', { className: 'dcm-qstate ' + (quotaMsg.kind === 'ok' ? 'dcm-ok' : 'dcm-qerr'), style: { marginTop: '4px' } }, quotaMsg.text)
          return el('div', { className: 'dcm-quota' }, head, el('div', { className: 'dcm-qgrid' }, cards), msgNode)
        }

        const card = !open ? null : el('div', { className: 'dcm-pop' + (pos !== null ? ' dcm-flipped' : '') },
          el('div', { className: 'dcm-card' },
          el('div', { className: 'dcm-head' },
            el('div', { className: 'dcm-title' }, 'DSH 费用监视'),
            el('div', { className: 'dcm-sub' }, mode === 'quota' ? '多供应商订阅额度' : spanLabel)),
          mode === 'quota' ? null : el('div', { className: 'dcm-headline' }, '¥' + money(total), el('span', null, '　' + rangeLabel)),
          mode === 'quota' ? null : el('div', { className: 'dcm-sub' }, num(tokens) + ' tokens · ' + String(requests) + ' 次调用'),
          mode === 'quota' ? null : livePanel(),
          tabBar,
          body,
          quotaPanel(),
          mode === 'quota' ? null : legend,
          mode === 'quota' ? null : modelDetails(),
          editingPanel,
          el('div', { className: 'dcm-foot' },
            el('span', null, mode === 'quota' ? '订阅额度' : rangeLabel),
            mode === 'quota' ? null : el('button', { className: 'dcm-btn', onClick: () => setExpanded(!expanded) }, expanded ? '逐模型 ▴' : '逐模型 ▾'),
            pos === null
              ? el('button', { className: 'dcm-btn', onClick: () => { const p = { left: Math.max(0, window.innerWidth - 200), top: Math.max(0, window.innerHeight - 120) }; setPos(p); savePos(p) } }, '浮动')
              : el('button', { className: 'dcm-btn', onClick: () => { setPos(null); savePos(null) } }, '归位'),
            el('button', {
              className: 'dcm-btn',
              onClick: () => {
                const cfg = data !== null && data.config !== undefined ? data.config : { note: '', rules: [] }
                setDraft(JSON.stringify({ note: cfg.note || '', rules: cfg.rules || [] }, null, 2))
                setEditing(true)
                setMsg(null)
              }
            }, editing ? '编辑中' : '编辑定价'))))

        const anchorStyle = pos === null ? undefined : { left: String(pos.left) + 'px', top: String(pos.top) + 'px' }

        const pill = el('div', {
          className: 'dcm-pill' + (open ? ' dcm-open' : '') + (dragging ? ' dcm-dragging' : ' dcm-draggable'),
          title: '悬停查看小时 / 日 / 月费用与订阅额度；按住可拖动位置',
          onPointerDown
        },
          el('span', { className: 'dcm-glyph' },
            el('svg', { viewBox: '0 0 16 16', width: 14, height: 14, 'aria-hidden': true },
              el('path', {
                d: 'M8 1.5a6.5 6.5 0 1 0 6.5 6.5H8V1.5Z',
                fill: 'none',
                stroke: 'currentColor',
                strokeWidth: 1.3
              }))),
          mode === 'quota'
            ? el('span', null, '订阅额度')
            : el('span', { style: { display: 'inline-flex', alignItems: 'center', gap: '6px' } },
              el('span', { className: 'dcm-amount' }, '¥' + money(total)),
              el('span', { className: 'dcm-sep', 'aria-hidden': true }, '·'),
              el('span', null, num(tokens) + ' tokens'),
              el('span', { className: 'dcm-sep', 'aria-hidden': true }, '·'),
              el('span', null, '按' + modeLabel)),
          // Reserved live slot. It is always in the DOM at a fixed width, so
          // the centred dock row never reflows; only its contents fade in
          // and out. Idle renders a placeholder instead of nothing.
          el('span', { className: 'dcm-liveslot' + (lvOn ? ' dcm-live-on' : '') },
            el('span', { className: 'dcm-live' + (lvOn ? ' dcm-live-on' : '') },
              lvOn
                ? el('b', null, tilde + fmtTps(lvRateLive) + ' tok/s')
                : el('span', { className: 'dcm-live-idle' }, '— tok/s'))))

        const hoverHandlers = {
          onMouseEnter: () => {
            if (closeRef.current !== null) { window.clearTimeout(closeRef.current); closeRef.current = null }
            if (!dragging) setOpen(true)
          },
          onMouseLeave: () => {
            if (editing || dragging) return
            // Closing on the raw leave event would fire while the pointer
            // crosses the gap between the pill and the card, so the card is
            // unreachable. Delay, and cancel the delay on re-entry.
            if (closeRef.current !== null) window.clearTimeout(closeRef.current)
            closeRef.current = window.setTimeout(() => {
              closeRef.current = null
              setOpen(false)
              setHover(null)
            }, 240)
          }
        }

        // Floating mode is portalled to <body>: a transformed or clipped dock
        // ancestor otherwise traps position:fixed in its own coordinate space,
        // which made the floating pill vanish. The card opens on the side with
        // room, and all coordinates are clamped to the visible viewport.
        if (pos !== null) {
          const vw = window.innerWidth
          const vh = window.innerHeight
          const left = Math.min(Math.max(8, pos.left), Math.max(8, vw - 150))
          const top = Math.min(Math.max(8, pos.top), Math.max(8, vh - 36))
          const cardW = Math.min(430, Math.max(240, vw - 28))
          const cardLeft = Math.min(Math.max(8, left), Math.max(8, vw - cardW - 8))
          const openBelow = top < 260
          const room = openBelow ? vh - top - 44 : top - 16
          const cardStyle = {
            position: 'fixed',
            left: String(cardLeft) + 'px',
            right: 'auto',
            top: openBelow ? String(top + 34) + 'px' : 'auto',
            bottom: openBelow ? 'auto' : String(vh - top + 10) + 'px',
            padding: 0,
            maxHeight: 'calc(100vh - 64px)'
          }
          const floatingCard = !open ? null : el('div', { className: 'dcm-pop', style: cardStyle },
            el('div', { className: 'dcm-card', style: { maxHeight: String(Math.max(180, room)) + 'px', width: String(cardW) + 'px', maxWidth: 'calc(100vw - 16px)', fontSize: '12px', lineHeight: 1.45, color: 'var(--dsw-alias-label-primary)' } },
              el('div', { className: 'dcm-head' },
                el('div', { className: 'dcm-title' }, 'DSH 费用监视'),
                el('div', { className: 'dcm-sub' }, mode === 'quota' ? '多供应商订阅额度' : spanLabel)),
              mode === 'quota' ? null : el('div', { className: 'dcm-headline' }, '¥' + money(total), el('span', null, '　' + rangeLabel)),
              mode === 'quota' ? null : el('div', { className: 'dcm-sub' }, num(tokens) + ' tokens · ' + String(requests) + ' 次调用'),
              mode === 'quota' ? null : livePanel(),
              tabBar,
              body,
              quotaPanel(),
              mode === 'quota' ? null : legend,
              mode === 'quota' ? null : modelDetails(),
              editingPanel,
              el('div', { className: 'dcm-foot' },
                el('span', null, mode === 'quota' ? '订阅额度' : rangeLabel),
                mode === 'quota' ? null : el('button', { className: 'dcm-btn', onClick: () => setExpanded(!expanded) }, expanded ? '逐模型 ▴' : '逐模型 ▾'),
                el('button', { className: 'dcm-btn', onClick: () => { setPos(null); savePos(null) } }, '归位'),
                el('button', {
                  className: 'dcm-btn',
                  onClick: () => {
                    const cfg = data !== null && data.config !== undefined ? data.config : { note: '', rules: [] }
                    setDraft(JSON.stringify({ note: cfg.note || '', rules: cfg.rules || [] }, null, 2))
                    setEditing(true)
                    setMsg(null)
                  }
                }, editing ? '编辑中' : '编辑定价'))))
          return ReactDOM.createPortal(
            el('div', { className: 'dcm-anchor dcm-floating', style: { left: String(left) + 'px', top: String(top) + 'px', zIndex: 120 }, ...hoverHandlers }, pill, floatingCard),
            document.body)
        }

        return el('div', { className: 'dcm-row' },
          el('div', { className: 'dcm-anchor', ...hoverHandlers }, pill, card))
      }

      try {
        slots.inject('conversation.composer.dock', () => slots.register({
          name: 'conversation.composer.dock',
          id: 'cost-speed',
          order: 1
        }, CostDock))
      } catch (error) {
        console.error('[cost-speed] dock registration failed', error)
      }
    }

    exports.inject = inject
    exports.apply = apply
    return module.exports
  }
})
