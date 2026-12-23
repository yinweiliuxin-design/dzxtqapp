/* One of the legal pages from the site (the same files the web app and the Android app show). */
const config = require('../../config.js');

Page({
  data: { src: '' },
  onLoad(options) {
    const id = options && options.id ? decodeURIComponent(options.id) : '';
    const page = config.legal.filter(item => item.id === id)[0] || config.legal[0];
    wx.setNavigationBarTitle({ title: page.title });
    this.setData({ src: config.origin + page.path });
  },
  onShareAppMessage() { return { title: config.name, path: '/pages/index/index' }; }
});
