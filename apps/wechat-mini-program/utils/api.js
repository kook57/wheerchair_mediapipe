// 由 deploy/run.py 从本地部署配置生成，仅含客户端可见的设置。
const { accountsUrl: baseUrl } = require('../runtime.config');

function request(path, { method = 'GET', data, token = wx.getStorageSync('token') } = {}) {
  return new Promise((resolve, reject) => {
    wx.request({
      url: baseUrl + path, method, data, timeout: 5000,
      header: { 'content-type': 'application/json', ...(token ? { Authorization: 'Bearer ' + token } : {}) },
      success: ({ statusCode, data: body }) => {
        if (statusCode >= 200 && statusCode < 300 && body && typeof body === 'object') {
          resolve({ code: 0, data: body });
          return;
        }
        const fallback = statusCode === 401 ? '请检查账号密码或重新登录' : '账号服务返回错误';
        const message = body && typeof body.message === 'string' ? body.message : fallback;
        resolve({ code: statusCode >= 400 ? statusCode : 502, message });
      },
      fail: () => reject(new Error('未连接到账号服务，请检查部署配置中的账号服务地址'))
    });
  });
}

function profileData(profile) {
  return { ...profile, _id: String(profile.id) };
}

async function authRequest(path, data) {
  const response = await request(path, { method: 'POST', data, token: '' });
  if (response.code === 0) response.data.userInfo = profileData(response.data.userInfo);
  return response;
}

async function profileRequest(path, options) {
  const response = await request(path, options);
  if (response.code === 0) response.data = profileData(response.data);
  return response;
}

module.exports = {
  openDemo: () => authRequest('/auth/demo'),
  register: data => authRequest('/auth/register', data),
  login: data => authRequest('/auth/login', data),
  loginWechat: code => authRequest('/auth/wechat-login', { code }),
  getUserInfo: token => profileRequest('/user/info', { token }),
  updateUserInfo: data => profileRequest('/user/update', { method: 'POST', data }),
  updateAvatar: avatar => profileRequest('/user/update-avatar', { method: 'POST', data: { avatarUrl: avatar } }),
  checkToken: () => request('/user/info').then(res => res.code === 0)
};
