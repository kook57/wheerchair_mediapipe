const app = getApp();
const api = require('../../utils/api.js');
const { previewDemo, wechatLogin } = require('../../runtime.config');

Page({
  data: {
    username: '',
    password: '',
    rememberPwd: false,
    previewDemo,
    wechatLogin,
    isLogging: false, // 是否正在登录
    errorMsg: '' // 错误信息显示
  },

  onLoad: function () {
    wx.removeStorageSync('password');
    this.setData({ username: wx.getStorageSync('username') || '' });
  },

  async openDemo() {
    if (!previewDemo || this.data.isLogging) return;
    this.setData({ isLogging: true, errorMsg: '' });
    try {
      const res = await api.openDemo();
      if (res.code !== 0) throw new Error(res.message || '演示模式启动失败');
      require('../../utils/userManager').saveUserInfo(res.data.userInfo, res.data.token);
      wx.switchTab({ url: '/pages/index/index' });
    } catch (err) {
      this.setData({ errorMsg: err.message });
    } finally {
      this.setData({ isLogging: false });
    }
  },

  async signInWithWechat() {
    if (!wechatLogin || this.data.isLogging) return;
    this.setData({ isLogging: true, errorMsg: '' });
    try {
      const code = await new Promise((resolve, reject) => wx.login({
        success: result => result.code ? resolve(result.code) : reject(new Error('微信未返回登录凭证')),
        fail: () => reject(new Error('无法启动微信登录'))
      }));
      const result = await api.loginWechat(code);
      if (result.code !== 0) throw new Error('微信登录失败，请稍后重试或使用账号密码');
      require('../../utils/userManager').saveUserInfo(result.data.userInfo, result.data.token);
      wx.switchTab({ url: '/pages/index/index' });
    } catch (error) {
      this.setData({ errorMsg: error.message });
    } finally {
      this.setData({ isLogging: false });
    }
  },

  // 输入用户名
  inputUsername: function(e) {
    this.setData({
      username: e.detail.value,
      errorMsg: '' // 清除错误信息
    });
  },

  // 输入密码
  inputPassword: function(e) {
    this.setData({
      password: e.detail.value,
      errorMsg: '' // 清除错误信息
    });
  },

  // 切换记住密码
  toggleRememberPwd: function() {
    this.setData({
      rememberPwd: !this.data.rememberPwd
    });
  },

  // 忘记密码
  forgotPassword: function() {
    wx.showModal({
      title: '忘记密码',
      content: '请联系管理员重置密码',
      showCancel: false
    });
  },

  // 账号密码由 Java 服务验证。
  login: function() {
    if (this.data.isLogging) return;
    const { username, password, rememberPwd } = this.data;

    if (!username || !password) {
      this.setData({
        errorMsg: '请输入用户名和密码'
      });
      return;
    }

    // 显示加载状态
    this.setData({
      isLogging: true,
      errorMsg: ''
    });

    // 调用API登录
    api.login({
      username: username,
      password: password
    }).then(res => {
      if (res.code === 0 && res.data) {
        if (rememberPwd) wx.setStorageSync('username', username);
        else wx.removeStorageSync('username');

        // 保存用户信息和token
        const userManager = require('../../utils/userManager');
        userManager.saveUserInfo(res.data.userInfo, res.data.token);

        this.setData({ isLogging: false, password: '' });
        // 登录成功跳转到首页
        wx.switchTab({
          url: '/pages/index/index'
        });
      } else {
        this.setData({
          errorMsg: res.message || '用户名或密码错误',
          isLogging: false
        });
      }
    }).catch(err => {
      console.error('登录失败', err);
      this.setData({
        errorMsg: err.message || '登录失败，请稍后重试',
        isLogging: false
      });
    });
  },

  // 跳转到注册页
  navigateToRegister: function() {
    wx.navigateTo({
      url: '/pages/register/register'
    });
  }
});
