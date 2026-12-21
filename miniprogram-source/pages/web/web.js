/* The web app. Only paths on the site's own domain are opened. */
const config = require('../../config.js');

function safePath(value) {
  let path = '/';
  try { path = decodeURIComponent(value || '/'); } catch (error) { path = '/'; }
  return /^\/(?![\/\\])[^\\\s]*$/.test(path) ? path : '/';
}

Page({
  data: { src: '' },
  onLoad(options) { this.setData({ src: config.origin + safePath(options && options.path) }); },
  // Shares the start page only: the address in the web-view can hold a sign-in ticket.
  onShareAppMessage() { return { title: config.name, path: '/pages/index/index' }; }
});
