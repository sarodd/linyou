// 小程序「发货信息管理」上报。
// 业务形态是到店核销（用户自提）：顾客到店核销 = 发货完成，必须上报，
// 否则这笔支付资金会一直冻结，无法结算（《商家自营类小程序运营规范》）。
// 文档：/wxa/sec/order/upload_shipping_info
const https = require('https')

function postJson(path, body) {
  const payload = JSON.stringify(body || {})
  return new Promise((resolve, reject) => {
    const req = https.request({
      hostname: 'api.weixin.qq.com',
      path,
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        'content-length': Buffer.byteLength(payload)
      },
      timeout: 8000
    }, (res) => {
      let raw = ''
      res.on('data', (c) => { raw += c })
      res.on('end', () => {
        try {
          resolve(JSON.parse(raw))
        } catch (e) {
          reject(new Error('响应不是 JSON：' + raw.slice(0, 200)))
        }
      })
    })
    req.on('timeout', () => req.destroy(new Error('请求微信超时')))
    req.on('error', reject)
    req.write(payload)
    req.end()
  })
}

// RFC3339、固定东八区：2026-12-08T12:58:00.000+08:00
function rfc3339(ts) {
  const t = Number(ts || Date.now())
  const d = new Date(t + 8 * 3600 * 1000)
  const p = (n, w) => String(n).padStart(w, '0')
  return d.getUTCFullYear() + '-' + p(d.getUTCMonth() + 1, 2) + '-' + p(d.getUTCDate(), 2) +
    'T' + p(d.getUTCHours(), 2) + ':' + p(d.getUTCMinutes(), 2) + ':' + p(d.getUTCSeconds(), 2) + '.000+08:00'
}

const q = (token) => '?access_token=' + encodeURIComponent(token)

// 是否已开通发货信息管理服务（必填 appid，缺了报 40097 请求参数非法）
function isTradeManaged(token, appid) {
  return postJson('/wxa/sec/order/is_trade_managed' + q(token), { appid: String(appid || '') })
}

// 是否已完成交易结算管理确认（即所有关联商户号都完成了订单管理授权或解绑）
function isConfirmationCompleted(token, appid) {
  return postJson('/wxa/sec/order/is_trade_management_confirmation_completed' + q(token), { appid: String(appid || '') })
}

// 上报发货：logistics_type=4（用户自提），自提场景不需要物流单号与快递公司
async function uploadShipping(token, opts) {
  const o = opts || {}
  if (!o.openid) return { ok: false, code: 'NO_OPENID' }
  const orderKey = o.transactionId
    ? { order_number_type: 2, transaction_id: o.transactionId }
    : { order_number_type: 1, mchid: String(o.mchid || ''), out_trade_no: String(o.outTradeNo || '') }

  const body = {
    order_key: orderKey,
    logistics_type: 4,
    delivery_mode: 1,
    shipping_list: [{ item_desc: String(o.itemDesc || '到店自提商品').slice(0, 120) }],
    upload_time: rfc3339(o.shippedAt),
    payer: { openid: o.openid }
  }

  const r = await postJson('/wxa/sec/order/upload_shipping_info' + q(token), body)
  const code = r && r.errcode !== undefined ? Number(r.errcode) : -1
  return { ok: code === 0, code: String(code), errmsg: (r && r.errmsg) || '', raw: r }
}

module.exports = { isTradeManaged, isConfirmationCompleted, uploadShipping, rfc3339 }
