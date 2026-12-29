/**
 * 多供应商订阅额度查询（移植自 Unstivl/mcode-quota 的额度读取思路）。
 *
 * 支持：Codex (ChatGPT)、OpenDesign、OpenCode Go、Command Code。
 * 所有凭据只在本机读取/保存，绝不返回给浏览器；对外请求仅限各供应商官方接口。
 */
import { mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs'
import { homedir } from 'node:os'
import { join } from 'node:path'

const FIVE_HOUR_MS = 5 * 60 * 60 * 1000
const WEEK_MS = 7 * 24 * 60 * 60 * 1000
const QUOTA_CACHE_MS = 5 * 60 * 1000
const OD_API_BASE = 'https://amr-api.open-design.ai/api'
const OC_USAGE_URL = 'https://opencode.ai/zen/go/v1/usage'
const OC_USER_AGENT = 'dsh-cost-speed/0.3.0'
const CC_BASE_URL = 'https://api.commandcode.ai'
const CHATGPT_USAGE_URL = 'https://chatgpt.com/backend-api/wham/usage'
const PROVIDER_ORDER = ['codex', 'opendesign', 'opencode-go', 'command-code']

const CC_PLAN_TOTALS = {
  'individual-go': 10,
  'individual-go-v1': 10,
  'individual-goat': 70,
  'individual-pro': 30,
  'individual-pro-v1': 80,
  'individual-provider': 15,
  'individual-max': 150,
  'individual-ultra': 300,
  'teams-pro': 40,
}
const CC_PLAN_NAMES = {
  'individual-go': 'Go',
  'individual-go-v1': 'Go',
  'individual-goat': 'GOAT',
  'individual-pro': 'Pro',
  'individual-pro-v1': 'Pro',
  'individual-provider': 'Provider',
  'individual-max': 'Max',
  'individual-ultra': 'Ultra',
  'teams-pro': 'Teams Pro',
}
const CC_PLAN_IDS = Object.keys(CC_PLAN_TOTALS).sort((a, b) => b.length - a.length)

function record(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value) ? value : null
}
function finite(value) {
  return typeof value === 'number' && Number.isFinite(value) ? value : null
}
function numeric(value) {
  if (typeof value === 'number' && Number.isFinite(value)) return value
  if (typeof value === 'string' && value.trim() !== '') {
    const parsed = Number(value.trim())
    if (Number.isFinite(parsed)) return parsed
  }
  return null
}
function text(value) {
  return typeof value === 'string' ? value.trim() : ''
}
function clampPercent(value) {
  if (!Number.isFinite(value)) return 0
  return Math.max(0, Math.min(100, value))
}
function timestamp(value) {
  if (typeof value === 'number' && Number.isFinite(value) && value > 0) return value < 1e12 ? value * 1000 : value
  if (typeof value === 'string' && value.trim() !== '') {
    const ms = Date.parse(value.trim())
    if (Number.isFinite(ms)) return ms
  }
  return null
}
function parseJson(raw) {
  try {
    return JSON.parse(raw)
  } catch {
    return null
  }
}
function unwrapData(root) {
  const inner = record(root?.data)
  return inner ?? root
}
function errorText(error) {
  const s = error instanceof Error ? error.message : String(error ?? '未知错误')
  return s.length > 240 ? s.slice(0, 240) + '…' : s
}
function quotaError(code, message) {
  const error = new Error(message)
  error.code = code
  return error
}

async function readResponse(url, options = {}, timeoutMs = 15000) {
  let res
  try {
    res = await fetch(url, { ...options, signal: AbortSignal.timeout(timeoutMs) })
  } catch (error) {
    throw quotaError('network', '请求失败：' + errorText(error))
  }
  let body = ''
  try {
    body = await res.text()
  } catch {
    body = ''
  }
  return { status: res.status, ok: res.ok, text: body, headers: res.headers }
}

function makeWindow(fields) {
  const usedPercent = clampPercent(fields.usedPercent ?? 0)
  return {
    key: fields.key,
    label: fields.label,
    usedPercent,
    remainingPercent: clampPercent(100 - usedPercent),
    resetsAt: fields.resetsAt ?? null,
    windowMs: fields.windowMs ?? null,
    windowMinutes: fields.windowMinutes ?? null,
    used: fields.used ?? null,
    cap: fields.cap ?? null,
    exceeded: fields.exceeded === true || usedPercent >= 100,
    status: fields.status ?? '',
  }
}

function planInfo(planId) {
  const raw = text(planId)
  if (raw === '') return { name: '', total: null }
  const normalized = raw.toLowerCase().replace(/_/g, '-')
  const id = CC_PLAN_IDS.find((candidate) => normalized.startsWith(candidate))
  if (id === undefined) return { name: raw, total: null }
  return { name: CC_PLAN_NAMES[id] ?? raw, total: CC_PLAN_TOTALS[id] ?? null }
}

function codexPlanLabel(planType) {
  const key = text(planType).toLowerCase()
  if (key === '') return ''
  const labels = { free: 'Free', plus: 'Plus', pro: 'Pro', team: 'Team', business: 'Business', enterprise: 'Enterprise', edu: 'Edu', go: 'Go' }
  return labels[key] ?? planType
}

function planDisplayName(tier) {
  const raw = text(tier)
  if (raw === '') return ''
  const normalized = raw.toLowerCase().replace(/[\s_]+/g, '-')
  if (normalized === 'go') return 'Go'
  if (normalized === 'plus' || normalized === 'go-plus') return 'Go Plus'
  if (normalized === 'pro' || normalized === 'go-pro') return 'Go Pro'
  if (normalized === 'max' || normalized === 'go-max') return 'Go Max'
  if (normalized === 'ultra' || normalized === 'go-ultra') return 'Go Ultra'
  if (normalized === 'free') return 'Free'
  return raw
}

function durationLabel(seconds) {
  const s = Math.max(0, Math.round(seconds))
  if (s === 18000) return '5 小时窗口'
  if (s === 604800) return '每周窗口'
  if (s === 2592000) return '月度额度'
  if (s > 0 && s % 86400 === 0) return `${s / 86400} 天窗口`
  if (s > 0 && s % 3600 === 0) return `${s / 3600} 小时窗口`
  return '额度窗口'
}

function monthlyWindowMs(resetsAt) {
  if (resetsAt === null) return null
  const end = new Date(resetsAt)
  const start = new Date(resetsAt)
  start.setMonth(start.getMonth() - 1)
  const ms = end.getTime() - start.getTime()
  return ms > 0 ? ms : null
}

// ── Codex (ChatGPT) ────────────────────────────────────────────────────────

function readCodexAuth() {
  const candidates = [
    join(homedir(), '.minimax', 'codex-auth.json'),
    join(homedir(), '.codex', 'auth.json'),
  ]
  for (const file of candidates) {
    let root = null
    try {
      root = JSON.parse(readFileSync(file, 'utf8'))
    } catch {
      continue
    }
    if (file.includes('.minimax')) {
      let entry = root && typeof root === 'object' ? root['openai-codex'] : null
      if (!entry || typeof entry !== 'object') {
        const values = root && typeof root === 'object' ? Object.values(root) : []
        entry = values.find((v) => v && typeof v === 'object' && v.type === 'oauth' && typeof v.access === 'string') ?? null
      }
      if (!entry || entry.type !== 'oauth' || typeof entry.access !== 'string' || entry.access === '') continue
      const rawExpires = entry.expires
      const expires =
        typeof rawExpires === 'number'
          ? rawExpires < 1e12
            ? rawExpires * 1000
            : rawExpires
          : Date.parse(String(rawExpires ?? ''))
      if (Number.isFinite(expires) && expires <= Date.now() + 15000) {
        throw quotaError('needs-auth', '本机 OpenAI Codex 登录已过期，请先在 MCode 中刷新登录')
      }
      return { access: entry.access, accountId: text(entry.accountId), source: 'MCode OAuth' }
    }
    const tokens = record(root?.tokens)
    if (!tokens || typeof tokens.access_token !== 'string' || tokens.access_token === '') continue
    return { access: tokens.access_token, accountId: text(tokens.account_id), source: 'Codex CLI' }
  }
  throw quotaError('needs-auth', '没有找到本机 OpenAI Codex 登录（~/.minimax/codex-auth.json 或 ~/.codex/auth.json）')
}

function normalizeCodex(json) {
  const windows = []
  const rate = record(json?.rate_limit)
  for (const key of ['primary_window', 'secondary_window']) {
    const w = record(rate?.[key])
    if (!w) continue
    const usedPercent = numeric(w.used_percent)
    if (usedPercent === null) continue
    const seconds = numeric(w.limit_window_seconds)
    const minutes = seconds !== null && seconds > 0 ? seconds / 60 : null
    const label = minutes === 300 ? '5 小时窗口' : minutes === 10080 ? '每周窗口' : minutes !== null ? `${Math.round(minutes)} 分钟窗口` : '限流窗口'
    windows.push(makeWindow({
      key: 'codex-' + (minutes !== null ? String(Math.round(minutes)) + 'm' : key),
      label,
      usedPercent,
      resetsAt: timestamp(w.reset_at),
      windowMs: minutes !== null ? minutes * 60 * 1000 : null,
      windowMinutes: minutes,
    }))
  }
  windows.sort((a, b) => (a.windowMinutes ?? 0) - (b.windowMinutes ?? 0))
  return windows
}

async function queryCodex() {
  const cred = readCodexAuth()
  const res = await readResponse(CHATGPT_USAGE_URL, {
    headers: {
      authorization: `Bearer ${cred.access}`,
      accept: 'application/json',
      'chatgpt-account-id': cred.accountId,
      'user-agent': 'codex_cli_rs/0.146.0',
    },
    redirect: 'manual',
  })
  if (res.status === 401 || res.status === 403) throw quotaError('needs-auth', `OpenAI Codex 登录被拒绝（HTTP ${res.status}），请先刷新登录`)
  if (!res.ok) throw quotaError('network', `Codex 额度接口返回 HTTP ${res.status}`)
  const json = parseJson(res.text)
  if (json === null) throw quotaError('network', 'Codex 额度接口返回的不是有效 JSON')
  const windows = normalizeCodex(json)
  if (windows.length === 0) throw quotaError('network', 'Codex 额度接口没有返回限流窗口')
  const c = record(json.credits)
  const credits = c
    ? { hasCredits: c.has_credits === true, unlimited: c.unlimited === true, balance: c.balance === undefined || c.balance === null ? null : String(c.balance) }
    : null
  const resetCredits = numeric(json.rate_limit_reset_credits?.available_count)
  let balanceText = ''
  if (credits !== null) {
    if (credits.unlimited) balanceText = 'Credits 无限'
    else if (credits.hasCredits && credits.balance !== null) balanceText = `Credits ${credits.balance}`
    else balanceText = 'Credits 无'
  }
  return {
    id: 'codex',
    name: 'Codex (ChatGPT)',
    status: 'ready',
    source: cred.source,
    account: text(json.email),
    planName: codexPlanLabel(text(json.plan_type)),
    planType: text(json.plan_type),
    fetchedAt: Date.now(),
    windows,
    balanceText,
    resetCredits,
    warnings: [],
  }
}

// ── Command Code ───────────────────────────────────────────────────────────

function parseCcPart(res, label) {
  let json = parseJson(res.text)
  const root = record(json)
  const errorObject = root ? record(root.error) : null
  const message = root ? text(errorObject?.message) || text(root.message) : ''
  if (res.status === 401 || res.status === 403) {
    return { status: res.status, ok: false, data: null, error: `${label}: HTTP ${res.status}（凭据无效或已过期）`, rejected: true }
  }
  if (!res.ok) return { status: res.status, ok: false, data: null, error: `${label}: HTTP ${res.status}${message ? ' ' + message : ''}`, rejected: false }
  if (root === null) return { status: res.status, ok: false, data: null, error: `${label}: 返回内容不是有效的 JSON`, rejected: false }
  if (root.success === false) return { status: res.status, ok: false, data: null, error: `${label}: ${message || '接口返回 success: false'}`, rejected: false }
  const inner = record(root.data)
  return { status: res.status, ok: true, data: inner ?? root, error: '', rejected: false }
}

function ccRollingWindow(limits, key) {
  const limit = record(record(limits)?.[key])
  const cap = finite(limit?.cap)
  const used = finite(limit?.used)
  if (cap === null || used === null || cap <= 0) return null
  const percent = clampPercent((used / cap) * 100)
  const reset = numeric(limit?.resetAt)
  return makeWindow({
    key,
    label: key === 'fiveHour' ? '5 小时窗口' : key === 'weekly' ? '每周窗口' : key === 'monthly' ? '月度额度' : '额度窗口',
    usedPercent: percent,
    resetsAt: reset !== null && reset > 0 ? (reset < 1e12 ? reset * 1000 : reset) : null,
    windowMs: key === 'fiveHour' ? FIVE_HOUR_MS : key === 'weekly' ? WEEK_MS : null,
    used,
    cap,
    exceeded: limit?.exceeded === true || percent >= 100,
  })
}

function analyzeCommandCode(input, now) {
  const credits = parseCcPart(input.credits, 'billing/credits')
  const subscriptions = parseCcPart(input.subscriptions, 'billing/subscriptions')
  const summary = parseCcPart(input.summary, 'usage/summary')
  const whoami = parseCcPart(input.whoami, 'whoami')
  const core = [credits, subscriptions, summary]
  const rejected = core.find((part) => part.rejected)
  if (rejected !== undefined) {
    throw quotaError('needs-auth', `API Key 无效或已过期（HTTP ${rejected.status}），请重新填写 Command Code API Key`)
  }
  const failures = core.filter((part) => !part.ok)
  if (failures.length === core.length) {
    throw quotaError('network', failures.map((part) => part.error).join('；') || '额度接口全部失败')
  }
  const warnings = failures.map((part) => part.error)
  const sub = subscriptions.ok ? subscriptions.data : null
  const sum = summary.ok ? summary.data : null
  const creditsData = credits.ok ? credits.data : null
  const who = whoami.ok ? whoami.data : null
  const periodEnd = text(sub?.currentPeriodEnd)
  const planId = text(sub?.planId)
  const plan = planInfo(planId)
  const summaryStartRaw = text(sum?.periodStart)
  const subStartRaw = text(sub?.currentPeriodStart)
  const summaryBasis = text(sum?.periodBasis)
  const periodScoped = subStartRaw !== null && subStartRaw !== '' || (summaryStartRaw !== '' && (summaryBasis === '' || summaryBasis === 'billing-period'))
  const creditsObj = record(creditsData?.credits)
  const monthlyRemaining = finite(creditsObj?.monthlyCredits)
  const purchased = finite(creditsObj?.purchasedCredits)
  const free = finite(creditsObj?.freeCredits)
  const planUsed = periodScoped ? finite(sum?.totalMonthlyCredits) : null
  const totalCost = finite(sum?.totalCost)
  let planSpent =
    planUsed ??
    (plan.total !== null && monthlyRemaining !== null
      ? plan.total - Math.max(0, monthlyRemaining)
      : null)
  if (planSpent === null && periodScoped && totalCost !== null && monthlyRemaining !== null) planSpent = totalCost
  const windows = []
  const monthly = (() => {
    if (planSpent === null || monthlyRemaining === null) return null
    const cap = planSpent + monthlyRemaining
    if (!(cap > 0)) return null
    const percent = clampPercent((planSpent / cap) * 100)
    const endMs = periodEnd === '' ? NaN : Date.parse(periodEnd)
    return makeWindow({
      key: 'monthly',
      label: '月度额度',
      usedPercent: percent,
      resetsAt: Number.isFinite(endMs) ? endMs : null,
      windowMs: null,
      used: planSpent,
      cap,
      exceeded: monthlyRemaining <= 0 || percent >= 100,
    })
  })()
  const windowLimits = record(creditsData?.windowLimits)
  const fiveHour = ccRollingWindow(windowLimits, 'fiveHour')
  const weekly = ccRollingWindow(windowLimits, 'weekly')
  if (fiveHour) windows.push(fiveHour)
  if (weekly) windows.push(weekly)
  if (monthly) windows.push(monthly)
  const tokensIn = finite(sum?.totalTokensIn)
  const tokensOut = finite(sum?.totalTokensOut)
  const totalTokens = finite(sum?.totalTokens) ?? (tokensIn !== null && tokensOut !== null ? tokensIn + tokensOut : null)
  const requests = finite(sum?.totalCount)
  const successRate = finite(sum?.successRate)
  const hasUsage = totalTokens !== null || requests !== null || totalCost !== null
  const user = record(who?.user)
  return {
    id: 'command-code',
    name: 'Command Code',
    status: 'ready',
    fetchedAt: now,
    account: text(user?.name) || text(user?.userName),
    planId,
    planName: plan.name || planId,
    planStatus: text(sub?.status),
    windows,
    balance: purchased !== null || free !== null ? { extra: (purchased ?? 0) + (free ?? 0), purchased, free } : null,
    tokens: hasUsage ? { total: totalTokens, input: tokensIn, output: tokensOut } : null,
    requests,
    successRate,
    cost: totalCost,
    warnings,
  }
}

async function queryCommandCode(getKey) {
  const key = await getKey('command-code')
  if (key === '') return { id: 'command-code', name: 'Command Code', status: 'needs-key', error: '未配置 Command Code API Key', fetchedAt: Date.now(), windows: [] }
  const headers = { authorization: `Bearer ${key}`, accept: 'application/json' }
  const [creditsRes, subsRes, whoamiRes] = await Promise.all([
    readResponse(`${CC_BASE_URL}/alpha/billing/credits`, { headers }),
    readResponse(`${CC_BASE_URL}/alpha/billing/subscriptions`, { headers }),
    readResponse(`${CC_BASE_URL}/alpha/whoami`, { headers }),
  ])
  let since = ''
  try {
    const parsed = JSON.parse(subsRes.text)
    const nested = parsed?.data?.currentPeriodStart
    const direct = parsed?.currentPeriodStart
    if (typeof nested === 'string' && nested !== '') since = nested
    else if (typeof direct === 'string') since = direct
  } catch {
    since = ''
  }
  const query = since === '' ? '' : `?since=${encodeURIComponent(since)}`
  const summaryRes = await readResponse(`${CC_BASE_URL}/alpha/usage/summary${query}`, { headers })
  return analyzeCommandCode({ credits: creditsRes, subscriptions: subsRes, whoami: whoamiRes, summary: summaryRes }, Date.now())
}

// ── OpenCode Go ────────────────────────────────────────────────────────────

function parseOcBlock(value) {
  const block = record(value)
  if (block === null) return null
  let percent = numeric(block.percent)
  if (percent === null) percent = numeric(block.usedPercent)
  if (percent === null) {
    const used = numeric(block.used)
    const limit = numeric(block.limit)
    if (used !== null && limit !== null && limit > 0) percent = (used / limit) * 100
  }
  const resetsAt = timestamp(block.resetsAt ?? block.resetAt ?? block.resets_at)
  const status = text(block.status)
  return { percent, resetsAt, status }
}

async function queryOpenCodeGo(getKey) {
  const key = await getKey('opencode-go')
  if (key === '') return { id: 'opencode-go', name: 'OpenCode Go', status: 'needs-key', error: '未配置 OpenCode Go API Key', fetchedAt: Date.now(), windows: [] }
  const res = await readResponse(OC_USAGE_URL, {
    headers: { authorization: 'Bearer ' + key, accept: 'application/json', 'user-agent': OC_USER_AGENT },
  })
  if (res.status === 401) throw quotaError('needs-auth', 'OpenCode API Key 无效或已过期，请重新填写')
  if (res.status === 403) {
    let cf = false
    for (const k of Object.keys(res.headers || {})) if (k.toLowerCase() === 'cf-mitigated') cf = true
    if (cf) throw quotaError('network', '请求被 Cloudflare 拦截（HTTP 403），请稍后重试')
    throw quotaError('inactive', '当前账号没有 OpenCode Go 订阅，或该 API Key 没有 Go 使用权（HTTP 403）')
  }
  if (!res.ok) throw quotaError('network', `OpenCode Go 请求失败（HTTP ${res.status}）`)
  const root = record(parseJson(res.text))
  if (root === null) throw quotaError('network', 'OpenCode Go 返回的数据格式无效')
  const usage = record(root.usage) ?? root
  const useBalanceValue = root.useBalance ?? usage.useBalance
  const useBalance = typeof useBalanceValue === 'boolean' ? useBalanceValue : null
  const now = Date.now()
  const specs = [
    { key: 'rolling', label: '5 小时窗口', aliases: ['rolling', 'rollingUsage'], windowMs: () => FIVE_HOUR_MS },
    { key: 'weekly', label: '每周窗口', aliases: ['weekly', 'weeklyUsage'], windowMs: () => WEEK_MS },
    { key: 'monthly', label: '月度额度', aliases: ['monthly', 'monthlyUsage'], windowMs: monthlyWindowMs },
  ]
  const windows = []
  for (const spec of specs) {
    let rawBlock
    for (const alias of spec.aliases) {
      rawBlock = usage[alias]
      if (rawBlock !== undefined && rawBlock !== null) break
    }
    const block = parseOcBlock(rawBlock)
    if (block === null || block.percent === null) continue
    const rateLimited = block.status.toLowerCase().replace(/[\s_]+/g, '-') === 'rate-limited'
    let percent = clampPercent(rateLimited ? Math.max(block.percent, 100) : block.percent)
    let resetsAt = block.resetsAt
    if (spec.key === 'rolling' && percent === 0 && resetsAt !== null && resetsAt - now >= FIVE_HOUR_MS - 120000) resetsAt = null
    windows.push(makeWindow({
      key: 'oc-' + spec.key,
      label: spec.label,
      usedPercent: percent,
      resetsAt,
      windowMs: spec.windowMs(resetsAt),
      exceeded: rateLimited || percent >= 100,
      status: block.status,
    }))
  }
  if (windows.length === 0) throw quotaError('network', 'OpenCode Go 返回的数据里没有可用的额度窗口')
  return { id: 'opencode-go', name: 'OpenCode Go', status: 'ready', fetchedAt: now, windows, useBalance, warnings: [] }
}

// ── OpenDesign ─────────────────────────────────────────────────────────────

function parseOdResponse(res, label) {
  if (res.status === 401 || res.status === 403) return { ok: false, auth: true, data: null, error: `${label}: HTTP ${res.status}（登录已过期）` }
  if (!res.ok) {
    let message = ''
    const root = record(parseJson(res.text))
    if (root !== null) {
      const errorObject = record(root.error)
      message = text(errorObject?.message) || text(root.message) || text(root.error)
    }
    return { ok: false, auth: false, data: null, error: `${label}: HTTP ${res.status}${message ? ' ' + message : ''}` }
  }
  const root = record(parseJson(res.text))
  if (root === null) return { ok: false, auth: false, data: null, error: `${label}: 返回内容不是有效的 JSON` }
  return { ok: true, auth: false, data: unwrapData(root), error: '' }
}

function parseOdWindows(raw, warnings) {
  const list = Array.isArray(raw) ? raw : []
  const windows = []
  for (let index = 0; index < list.length; index += 1) {
    const item = record(list[index])
    if (item === null) continue
    const cap = numeric(item.limitCredits)
    if (cap === null || cap <= 0) continue
    const remainingRaw = numeric(item.remainingCredits)
    const usedRaw = numeric(item.usedCredits)
    const used = usedRaw ?? (remainingRaw !== null ? cap - remainingRaw : 0)
    const remaining = remainingRaw ?? cap - used
    const percent = clampPercent((used / cap) * 100)
    const durationSeconds = numeric(item.durationSeconds) ?? 0
    windows.push(makeWindow({
      key: 'od-' + (text(item.policyId) || String(index + 1)),
      label: durationLabel(durationSeconds),
      usedPercent: percent,
      resetsAt: timestamp(item.resetsAt),
      windowMs: durationSeconds > 0 ? durationSeconds * 1000 : null,
      windowMinutes: durationSeconds > 0 ? durationSeconds / 60 : null,
      used,
      cap,
      exceeded: remaining <= 0 || percent >= 100,
    }))
  }
  if (Array.isArray(raw) && windows.length === 0 && list.length > 0) warnings.push('OpenDesign 返回的额度窗口缺少有效上限，已忽略。')
  windows.sort((a, b) => (a.windowMs ?? 0) - (b.windowMs ?? 0))
  return windows
}

async function queryOpenDesign(config) {
  const key = text(config.openDesign?.controlKey)
  if (key === '') return { id: 'opendesign', name: 'OpenDesign', status: 'needs-auth', error: '未连接 OpenDesign', fetchedAt: Date.now(), windows: [] }
  const headers = { authorization: 'Bearer ' + key, accept: 'application/json' }
  const now = Date.now()
  const walletRes = await readResponse(`${OD_API_BASE}/v1/wallet/balance`, { headers })
  const wallet = parseOdResponse(walletRes, 'OpenDesign 钱包')
  if (!wallet.ok || wallet.data === null) {
    if (wallet.auth) return { id: 'opendesign', name: 'OpenDesign', status: 'needs-auth', error: 'OpenDesign 登录已过期，请重新连接', fetchedAt: now, windows: [] }
    return { id: 'opendesign', name: 'OpenDesign', status: 'error', error: wallet.error, fetchedAt: now, windows: [] }
  }
  const workspaceId = text(wallet.data.workspaceId)
  if (workspaceId === '') return { id: 'opendesign', name: 'OpenDesign', status: 'error', error: 'OpenDesign 钱包接口未返回工作区 ID', fetchedAt: now, windows: [] }
  const planBase = `${OD_API_BASE}/v1/workspaces/${encodeURIComponent(workspaceId)}/billing`
  let planRes = await readResponse(`${planBase}/preflight`, { headers })
  if (planRes.status === 404 || planRes.status === 405) planRes = await readResponse(`${planBase}/coding-plan-usage`, { headers })
  const plan = parseOdResponse(planRes, 'OpenDesign Coding Plan')
  if (!plan.ok || plan.data === null) {
    if (plan.auth) return { id: 'opendesign', name: 'OpenDesign', status: 'needs-auth', error: 'OpenDesign 登录已过期，请重新连接', fetchedAt: now, windows: [] }
    return { id: 'opendesign', name: 'OpenDesign', status: 'error', error: plan.error, fetchedAt: now, windows: [] }
  }
  const warnings = []
  const root = plan.data
  const codingPlan = record(root.codingPlan) ?? root
  const windows = parseOdWindows(codingPlan.windows, warnings)
  const tier = text(codingPlan.tier) || text(root.tier)
  const eligibleFlag = typeof codingPlan.eligible === 'boolean' ? codingPlan.eligible : null
  const eligible = windows.length > 0 || eligibleFlag === true || (eligibleFlag === null && tier !== '' && tier.toLowerCase() !== 'free')
  const walletBalance = numeric(wallet.data.balanceUsd)
  const planBalance = numeric(root.balanceUsd)
  return {
    id: 'opendesign',
    name: 'OpenDesign',
    status: 'ready',
    fetchedAt: now,
    tier,
    planName: planDisplayName(tier),
    eligible,
    account: text(config.openDesign?.account),
    workspaceId,
    balance: { usd: walletBalance ?? planBalance },
    windows,
    warnings,
  }
}

function odDeviceStart(raw) {
  const root = parseJson(raw)
  const data = unwrapData(record(root))
  if (data === null) return null
  const deviceId = text(data.deviceId)
  const deviceSecret = text(data.deviceSecret)
  const userCode = text(data.userCode)
  if (deviceId === '' || deviceSecret === '' || userCode === '') return null
  const activationUrl = text(data.activationUrl) || `https://open-design.ai/cloud/cli/activate?deviceId=${encodeURIComponent(deviceId)}&userCode=${encodeURIComponent(userCode)}`
  const poll = numeric(data.pollIntervalSeconds)
  return {
    deviceId,
    deviceSecret,
    userCode,
    activationUrl,
    expiresAt: timestamp(data.expiresAt),
    pollIntervalSeconds: poll !== null && poll > 0 ? poll : 2,
    status: text(data.status) || 'pending',
  }
}

function odDeviceToken(raw) {
  const root = parseJson(raw)
  const data = unwrapData(record(root))
  if (data === null) return null
  const status = text(data.status)
  if (status === '') return null
  const user = record(data.user)
  return {
    status,
    controlKey: text(data.controlKey),
    runtimeKey: text(data.runtimeKey),
    account: text(user?.email) || text(user?.name),
  }
}

export function createQuotaService(options) {
  const getCredential = typeof options.getCredential === 'function' ? options.getCredential : async () => ''
  const getStorageDir = typeof options.getStorageDir === 'function' ? options.getStorageDir : () => null
  const log = typeof options.log === 'function' ? options.log : () => {}
  let cache = { at: 0, data: null }
  let inflight = null
  let config = null
  let configPath = null
  let loaded = false

  function resolveConfigPath() {
    if (configPath !== null) return configPath
    let dir = getStorageDir()
    if (dir === null || dir === undefined || dir === '') {
      const envHome = typeof process.env.DSH_HOME === 'string' && process.env.DSH_HOME.length > 0 ? process.env.DSH_HOME : null
      dir = join(envHome !== null ? envHome : join(homedir(), '.dsh'), 'cost-monitor')
    }
    try {
      mkdirSync(dir, { recursive: true, mode: 0o700 })
    } catch (error) {
      log('quota dir', error)
    }
    configPath = join(dir, 'quota.json')
    return configPath
  }

  function normalizeConfig(raw) {
    const root = record(raw) ?? {}
    const keys = record(root.keys) ?? {}
    const od = record(root.openDesign) ?? {}
    const dev = record(root.odDevice)
    return {
      version: 1,
      keys: {
        opencodeGo: text(keys.opencodeGo),
        commandCode: text(keys.commandCode),
      },
      openDesign: {
        controlKey: text(od.controlKey),
        account: text(od.account),
      },
      odDevice: dev
        ? {
            deviceId: text(dev.deviceId),
            deviceSecret: text(dev.deviceSecret),
            userCode: text(dev.userCode),
            activationUrl: text(dev.activationUrl),
            expiresAt: numeric(dev.expiresAt),
            pollIntervalSeconds: numeric(dev.pollIntervalSeconds) ?? 2,
          }
        : null,
    }
  }

  function loadConfig() {
    if (loaded) return config
    loaded = true
    const path = resolveConfigPath()
    let raw = null
    try {
      raw = JSON.parse(readFileSync(path, 'utf8'))
    } catch {
      raw = null
    }
    config = normalizeConfig(raw)
    return config
  }

  function saveConfig() {
    const path = resolveConfigPath()
    const textValue = JSON.stringify(config, null, 2)
    try {
      const staging = path + '.tmp'
      writeFileSync(staging, textValue, { encoding: 'utf8', mode: 0o600 })
      renameSync(staging, path)
      return true
    } catch (error) {
      log('quota save', error)
      return false
    }
  }

  async function getKey(provider) {
    const cfg = loadConfig()
    if (provider === 'opencode-go') {
      if (cfg.keys.opencodeGo !== '') return cfg.keys.opencodeGo
      for (const name of ['OPENCODE_GO_API_KEY', 'OPENCODE_API_KEY']) {
        const value = await getCredential(name)
        if (text(value) !== '') return text(value)
      }
      return ''
    }
    if (provider === 'command-code') {
      if (cfg.keys.commandCode !== '') return cfg.keys.commandCode
      for (const name of ['COMANDCODE_API_KEY', 'COMMANDCODE_API_KEY']) {
        const value = await getCredential(name)
        if (text(value) !== '') return text(value)
      }
      return ''
    }
    return ''
  }

  async function safeProvider(id, name, fn) {
    try {
      return await fn()
    } catch (error) {
      const code = error && typeof error === 'object' ? error.code : undefined
      const status = code === 'needs-auth' ? 'needs-auth' : code === 'needs-key' ? 'needs-key' : code === 'inactive' ? 'inactive' : 'error'
      return { id, name, status, error: errorText(error), fetchedAt: Date.now(), windows: [] }
    }
  }

  async function refresh() {
    loadConfig()
    const providers = await Promise.all([
      safeProvider('codex', 'Codex (ChatGPT)', queryCodex),
      safeProvider('opendesign', 'OpenDesign', () => queryOpenDesign(config)),
      safeProvider('opencode-go', 'OpenCode Go', () => queryOpenCodeGo(getKey)),
      safeProvider('command-code', 'Command Code', () => queryCommandCode(getKey)),
    ])
    const ordered = PROVIDER_ORDER.map((id) => providers.find((p) => p.id === id)).filter(Boolean)
    return { ok: true, fetchedAt: Date.now(), providers: ordered }
  }

  async function snapshot(opts = {}) {
    loadConfig()
    const force = opts.force === true
    const now = Date.now()
    if (!force && cache.data !== null && now - cache.at < QUOTA_CACHE_MS) {
      return { ...cache.data, cached: true }
    }
    if (inflight !== null) return inflight
    inflight = refresh()
      .then((data) => {
        cache = { at: Date.now(), data }
        return data
      })
      .finally(() => {
        inflight = null
      })
    return inflight
  }

  async function saveKey(provider, key) {
    const cfg = loadConfig()
    const value = text(key)
    if (provider === 'opencode-go') cfg.keys.opencodeGo = value
    else if (provider === 'command-code') cfg.keys.commandCode = value
    else throw new Error('unsupported provider')
    const saved = saveConfig()
    cache = { at: 0, data: null }
    return saved
  }

  async function startOpenDesignAuth() {
    const res = await readResponse(`${OD_API_BASE}/v1/cli/device-authorizations`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', accept: 'application/json' },
      body: JSON.stringify({ cliVersion: '0.4.0', host: 'MCode', profile: 'prod' }),
    })
    if (!res.ok) throw new Error(`OpenDesign 授权接口 HTTP ${res.status}`)
    const parsed = odDeviceStart(res.text)
    if (parsed === null) throw new Error('OpenDesign 授权接口返回的数据格式无效')
    const cfg = loadConfig()
    cfg.odDevice = {
      deviceId: parsed.deviceId,
      deviceSecret: parsed.deviceSecret,
      userCode: parsed.userCode,
      activationUrl: parsed.activationUrl,
      expiresAt: parsed.expiresAt,
      pollIntervalSeconds: parsed.pollIntervalSeconds,
    }
    saveConfig()
    return {
      ok: true,
      deviceId: parsed.deviceId,
      userCode: parsed.userCode,
      activationUrl: parsed.activationUrl,
      expiresAt: parsed.expiresAt,
      pollIntervalSeconds: parsed.pollIntervalSeconds,
      status: parsed.status,
    }
  }

  async function pollOpenDesignAuth() {
    const cfg = loadConfig()
    const dev = cfg.odDevice
    if (dev === null || dev.deviceId === '' || dev.deviceSecret === '') return { ok: true, status: 'idle' }
    if (dev.expiresAt !== null && Number.isFinite(dev.expiresAt) && dev.expiresAt > 0 && dev.expiresAt <= Date.now()) {
      cfg.odDevice = null
      saveConfig()
      return { ok: true, status: 'expired', error: 'OpenDesign 授权码已过期，请重新连接' }
    }
    const res = await readResponse(`${OD_API_BASE}/v1/cli/device-authorizations/${encodeURIComponent(dev.deviceId)}/token`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', accept: 'application/json' },
      body: JSON.stringify({ deviceSecret: dev.deviceSecret }),
    })
    if (!res.ok) {
      if ([400, 404, 409, 410].includes(res.status)) {
        cfg.odDevice = null
        saveConfig()
        return { ok: true, status: 'expired', error: `OpenDesign 授权失败（HTTP ${res.status}），请重新连接` }
      }
      return { ok: false, status: 'pending', error: `OpenDesign 授权轮询失败（HTTP ${res.status}）` }
    }
    const token = odDeviceToken(res.text)
    if (token === null) return { ok: true, status: 'pending' }
    if (token.status === 'approved') {
      if (token.controlKey === '') return { ok: false, status: 'pending', error: 'OpenDesign 授权响应缺少 controlKey' }
      cfg.openDesign.controlKey = token.controlKey
      cfg.openDesign.account = token.account
      cfg.odDevice = null
      saveConfig()
      cache = { at: 0, data: null }
      return { ok: true, status: 'approved', account: token.account }
    }
    if (token.status === 'expired' || token.status === 'rejected') {
      cfg.odDevice = null
      saveConfig()
      return { ok: true, status: token.status, error: token.status === 'expired' ? 'OpenDesign 授权码已过期，请重新连接' : 'OpenDesign 授权被拒绝，请重新连接' }
    }
    return { ok: true, status: token.status }
  }

  return {
    snapshot,
    saveKey,
    startOpenDesignAuth,
    pollOpenDesignAuth,
    getKey,
  }
}
