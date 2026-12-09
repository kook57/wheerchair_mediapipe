// 用户信息管理模块
const app = getApp ? getApp() : null;
const api = require('./api');

/**
 * 用户信息管理模块
 * 提供统一的用户登录状态和信息管理
 */
const userManager = {
  /**
   * 获取当前用户信息
   * @returns {Object|null} 用户信息对象，未登录时返回null
   */
  getUserInfo() {
    if (app) {
      return app.globalData.userInfo || wx.getStorageSync('userInfo') || null;
    }
    return wx.getStorageSync('userInfo') || null;
  },

  /**
   * 检查是否已登录
   * @returns {Boolean} 是否已登录
   */
  isLoggedIn() {
    if (app) {
      return app.globalData.isLoggedIn || !!wx.getStorageSync('token');
    }
    return !!wx.getStorageSync('token');
  },

  /**
   * 设置登录状态监听器
   * @param {Function} callback 登录状态变化回调函数
   */
  setLoginStatusListener(callback) {
    if (app) {
      app.watchLoginStatus(callback);
    }
  },

  /**
   * 保存用户信息
   * @param {Object} userInfo 用户信息对象
   * @param {String} token JWT令牌
   */
  saveUserInfo(userInfo, token) {
    // 保存到全局数据
    if (app) {
      app.globalData.userInfo = userInfo;
      app.globalData.isLoggedIn = true;
      app.globalData.token = token;
    }

    // 保存到本地存储
    wx.setStorageSync('userInfo', userInfo);
    wx.setStorageSync('token', token);

    // 触发登录状态变化回调
    if (app && app.globalData.loginStatusCallback) {
      app.globalData.loginStatusCallback({
        isLoggedIn: true,
        userInfo: userInfo
      });
    }
  },

  /**
   * 清除用户信息（登出）
   */
  clearUserInfo() {
    // 清除全局数据
    if (app) {
      app.globalData.userInfo = null;
      app.globalData.isLoggedIn = false;
      app.globalData.token = null;
    }

    // 清除本地存储
    wx.removeStorageSync('userInfo');
    wx.removeStorageSync('token');

    // 保留记住的用户名密码，不清除

    // 触发登录状态变化回调
    if (app && app.globalData.loginStatusCallback) {
      app.globalData.loginStatusCallback({
        isLoggedIn: false,
        userInfo: null
      });
    }
  },

  /**
   * 更新用户信息
   * @param {Object} userInfo 要更新的用户信息
   * @returns {Promise} 更新结果
   */
  updateUserInfo(userInfo) {
    const currentUser = this.getUserInfo();
    if (!currentUser || !currentUser._id) {
      return Promise.reject(new Error('用户未登录'));
    }

    const updatedUserInfo = { ...currentUser, ...userInfo };

    // 更新本地数据
    if (app) {
      app.globalData.userInfo = updatedUserInfo;
    }
    wx.setStorageSync('userInfo', updatedUserInfo);

    // 触发登录状态变化回调
    if (app && app.loginStatusCallback) {
      app.loginStatusCallback({
        isLoggedIn: true,
        userInfo: updatedUserInfo
      });
    }

    if (api) {
      return api.updateUserInfo(userInfo);
    }

    return Promise.resolve({ errMsg: 'updateUserInfo:ok' });
  },

  /**
   * 更新用户头像
   * @param {String} avatarUrl 头像URL
   */
  updateAvatar(avatarUrl) {
    if (!this.isLoggedIn()) return;

    const userInfo = this.getUserInfo();
    userInfo.avatar = avatarUrl;

    // 更新全局数据和本地存储
    if (app) {
      app.globalData.userInfo = userInfo;
    }
    wx.setStorageSync('userInfo', userInfo);

    // 实际项目中调用API更新服务器上的头像
    if (api) {
      api.updateAvatar(avatarUrl).then(res => {
        console.log('头像更新成功');
      }).catch(err => {
        console.error('头像更新失败', err);
      });
    }
  },

  /**
   * 检查登录状态，未登录则跳转到登录页
   * @param {Object} options 配置项
   * @param {Boolean} options.redirect 是否使用重定向而非导航
   * @returns {Boolean} 是否已登录
   */
  checkLogin(options = {}) {
    const isLogged = this.isLoggedIn();
    if (!isLogged) {
      if (options.redirect) {
        wx.redirectTo({
          url: '/pages/login/login'
        });
      } else {
        wx.navigateTo({
          url: '/pages/login/login'
        });
      }
    }
    return isLogged;
  },

  /**
   * 用户注册
   * @param {Object} userData 用户注册数据
   * @returns {Promise} 注册结果Promise
   */
  register(userData) {
    return new Promise((resolve, reject) => {
      // 参数验证
      if (!userData.username || !userData.password) {
        return reject(new Error('用户名和密码不能为空'));
      }

      if (userData.password.length < 6) {
        return reject(new Error('密码至少需要6个字符'));
      }

      if (userData.phone && !/^1\d{10}$/.test(userData.phone)) {
        return reject(new Error('手机号格式不正确'));
      }

      // 调用API进行注册
      api.register(userData)
        .then(result => {
          if (result && result.code === 0 && result.data && result.data.userInfo && result.data.token) {
            // 注册成功，保存用户信息和token
            this.saveUserInfo(result.data.userInfo, result.data.token);
            resolve(result.data);
          } else {
            // 服务器返回错误
            reject(new Error(result.message || '注册失败，请稍后重试'));
          }
        })
        .catch(err => {
          console.error('注册失败', err);
          reject(err);
        });
    });
  },

  /**
   * 用户登录
   * @param {Object} loginData 登录数据
   * @returns {Promise} 登录结果Promise
   */
  login(loginData) {
    return new Promise((resolve, reject) => {
      // 参数验证
      if (!loginData.username || !loginData.password) {
        return reject(new Error('用户名和密码不能为空'));
      }

      // 调用API进行登录
      api.login(loginData)
        .then(result => {
          if (result && result.code === 0 && result.data && result.data.userInfo && result.data.token) {
            // 登录成功，保存用户信息和token
            this.saveUserInfo(result.data.userInfo, result.data.token);
            resolve(result.data);
          } else {
            // 服务器返回错误
            reject(new Error(result.message || '登录失败，用户名或密码错误'));
          }
        })
        .catch(err => {
          console.error('登录失败', err);
          reject(err);
        });
    });
  },

  /**
   * 微信一键登录或注册
   * @param {Object} options 参数对象
   * @param {String} options.jsCode 微信登录凭证
   * @param {String} options.phoneCode 用户手机号的凭证
   * @param {Object} options.userInfo 用户信息（可选，包含头像等）
   * @returns {Promise} 登录结果Promise
   */
  wechatLoginOrRegister(options = {}) {
    return new Promise((resolve, reject) => {
      if (!options.jsCode) {
        return reject(new Error('缺少微信登录凭证'));
      }

      if (!options.phoneCode) {
        return reject(new Error('缺少手机号授权凭证'));
      }

      // 调用API进行微信登录或注册
      api.wechatLogin({
        code: options.jsCode,
        phoneCode: options.phoneCode,
        userInfo: options.userInfo || {}
      })
      .then(result => {
        if (result && result.code === 0 && result.data && result.data.userInfo && result.data.token) {
          // 处理成功，保存用户信息和token
          this.saveUserInfo(result.data.userInfo, result.data.token);
          resolve(result.data);
        } else {
          // 服务器返回错误
          reject(new Error(result.message || '微信登录失败，请稍后重试'));
        }
      })
      .catch(err => {
        console.error('微信登录或注册失败', err);
        reject(err);
      });
    });
  },

  /**
   * 手机号码登录
   * @param {Object} options 参数对象
   * @param {String} options.phone 手机号码
   * @param {String} options.verifyCode 验证码
   * @returns {Promise} 登录结果Promise
   */
  phoneLogin(options = {}) {
    return new Promise((resolve, reject) => {
      // 参数验证
      if (!options.phone) {
        return reject(new Error('请输入手机号码'));
      }

      if (!/^1\d{10}$/.test(options.phone)) {
        return reject(new Error('手机号格式不正确'));
      }

      if (!options.verifyCode) {
        return reject(new Error('请输入验证码'));
      }

      // 调用API进行手机号验证码登录
      api.verifyCodeLogin({
        phone: options.phone,
        code: options.verifyCode
      })
      .then(result => {
        if (result && result.code === 0 && result.data && result.data.userInfo && result.data.token) {
          // 登录成功，保存用户信息和token
          this.saveUserInfo(result.data.userInfo, result.data.token);
          resolve(result.data);
        } else {
          // 服务器返回错误
          reject(new Error(result.message || '验证码登录失败，验证码可能已过期'));
        }
      })
      .catch(err => {
        console.error('手机登录失败', err);
        reject(err);
      });
    });
  },

  /**
   * 获取验证码
   * @param {String} phone 手机号码
   * @returns {Promise} 获取结果Promise
   */
  getVerifyCode(phone) {
    // 参数验证
    if (!phone) {
      return Promise.reject(new Error('请输入手机号码'));
    }

    if (!/^1\d{10}$/.test(phone)) {
      return Promise.reject(new Error('手机号格式不正确'));
    }

    return api.getVerifyCode(phone);
  }
};

module.exports = userManager;
