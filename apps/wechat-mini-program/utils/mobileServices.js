const { servicesUrl, deviceUrl } = require('../runtime.config');

function request(url, { method = 'GET', data, token } = {}) {
  return new Promise((resolve, reject) => {
    wx.request({
      url, method, data, timeout: 10000,
      header: { 'content-type': 'application/json', ...(token ? { Authorization: 'Bearer ' + token } : {}) },
      success: ({ statusCode, data: body }) => {
        if (statusCode >= 200 && statusCode < 300 && body && typeof body === 'object') {
          resolve(body);
        } else {
          reject(new Error(body && body.message || '请求失败（' + statusCode + '）'));
        }
      },
      fail: () => reject(new Error('连接失败，请检查网络和服务配置'))
    });
  });
}

function lookup(path, data) {
  const token = wx.getStorageSync('token');
  if (!servicesUrl || !token) return Promise.reject(new Error('请先登录并配置数据服务'));
  return request(servicesUrl + '/api/mobile' + path, { data, token });
}

module.exports = {
  lookup,
  deviceStatus: () => request(deviceUrl + '/api/status'),
  deviceBattery: () => request(deviceUrl + '/api/battery'),
  deviceCommand: command => request(deviceUrl + '/wheelchair/control', { method: 'POST', data: { command } })
};
