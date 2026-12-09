// 围栏页面共享本机存储。
const key = 'previewFences';
const list = () => wx.getStorageSync(key) || [];
const get = id => list().find(item => String(item.id) === String(id));
function save(fence) {
  const items = list().filter(item => item.id !== fence.id);
  wx.setStorageSync(key, [...items, fence]);
}
function remove(id) {
  wx.setStorageSync(key, list().filter(item => String(item.id) !== String(id)));
}
module.exports = { list, get, save, remove };
