/* Sign-in page. 手机号快速验证 gives a one-time code; the server swaps it for the phone number and returns a
   ticket, which the web-view opens at /auth/ticket to get its own session cookie (wx.request and the
   web-view do not share cookies). The person can also sign in with an SMS code inside the web app, or
   skip signing in. */
const config = require('../../config.js');
const SHOWN = ['terms', 'privacy', 'children'];

function openWeb(path, replace) {
  const url = '/pages/web/web?path=' + encodeURIComponent(path);
  (replace ? wx.redirectTo : wx.navigateTo)({ url });
}

Page({
  data: {
    name: config.name,
    agreed: false,
    busy: false,
    legal: config.legal.filter(page => SHOWN.indexOf(page.id) >= 0)
  },
  toggleAgree() { this.setData({ agreed: !this.data.agreed }); },
  needAgree() { wx.showToast({ title: '请先阅读并同意用户协议和隐私政策', icon: 'none', duration: 2500 }); },
  openLegal(event) { wx.navigateTo({ url: '/pages/legal/legal?id=' + encodeURIComponent(event.currentTarget.dataset.id) }); },
  smsLogin() { openWeb('/login.html?return_to=' + encodeURIComponent('/#account')); },
  browse() { openWeb('/'); },
  onPhone(event) {
    const code = event && event.detail && event.detail.code;
    if (!code) {
      // Refused, or the WeChat version is too old to give a code.
      wx.showToast({ title: '没有获得手机号，可以改用短信验证码登录', icon: 'none', duration: 3000 });
      return;
    }
    if (this.data.busy || !this.data.agreed) return;
    this.setData({ busy: true });
    wx.request({
      url: config.origin + '/api/auth/wechat/phone',
      method: 'POST',
      header: { 'Content-Type': 'application/json' },
      data: { code, agree: true },
      timeout: 15000,
      success: res => {
        const body = res.data || {};
        if (res.statusCode === 200 && body.ticket && body.ticketPath === '/auth/ticket') {
          openWeb(body.ticketPath + '?t=' + encodeURIComponent(body.ticket) + '&return_to=' + encodeURIComponent('/#account'), true);
        } else {
          wx.showModal({ title: '登录没有完成', content: (body.error && body.error.message) || '请稍后再试，或改用短信验证码登录。', showCancel: false });
        }
      },
      fail: () => wx.showModal({ title: '网络连接失败', content: '请检查网络后重试。', showCancel: false }),
      complete: () => this.setData({ busy: false })
    });
  },
  onShareAppMessage() { return { title: config.name, path: '/pages/index/index' }; }
});
