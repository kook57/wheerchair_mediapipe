// pages/register/register.js
const app = getApp();
const api = require('../../utils/api.js');

Page({

  /**
   * 页面的初始数据
   */
  data: {
    username: '',
    password: '',
    confirmPassword: '',
    nickname: '',
    avatarUrl: '',
    agreed: false,
    isRegistering: false, // 是否正在注册中

    // 表单验证错误信息
    usernameError: '',
    passwordError: '',
    confirmPasswordError: '',
    nicknameError: '',
    errorMsg: ''
  },

  /**
   * 生命周期函数--监听页面加载
   */
  onLoad(options) {

  },

  /**
   * 生命周期函数--监听页面初次渲染完成
   */
  onReady() {

  },

  /**
   * 生命周期函数--监听页面显示
   */
  onShow() {

  },

  /**
   * 生命周期函数--监听页面隐藏
   */
  onHide() {

  },

  /**
   * 生命周期函数--监听页面卸载
   */
  onUnload() {
    // 页面卸载时清除定时器
    if (this.data.timer) {
      clearInterval(this.data.timer);
    }
  },

  /**
   * 页面相关事件处理函数--监听用户下拉动作
   */
  onPullDownRefresh() {

  },

  /**
   * 页面上拉触底事件的处理函数
   */
  onReachBottom() {

  },

  /**
   * 用户点击右上角分享
   */
  onShareAppMessage() {

  },

  // 输入用户名
  inputUsername: function(e) {
    this.setData({
      username: e.detail.value,
      usernameError: ''
    });
  },

  // 输入密码
  inputPassword: function(e) {
    this.setData({
      password: e.detail.value,
      passwordError: ''
    });

    // 如果已输入确认密码，则检查是否一致
    if (this.data.confirmPassword) {
      this.checkPasswordMatch();
    }
  },

  // 输入确认密码
  inputConfirmPassword: function(e) {
    this.setData({
      confirmPassword: e.detail.value,
      confirmPasswordError: ''
    });

    this.checkPasswordMatch();
  },

  // 检查密码是否匹配
  checkPasswordMatch: function() {
    if (this.data.password !== this.data.confirmPassword) {
      this.setData({
        confirmPasswordError: '两次密码输入不一致'
      });
      return false;
    }
    return true;
  },

  // 输入昵称
  inputNickname: function(e) {
    this.setData({
      nickname: e.detail.value,
      nicknameError: ''
    });
  },

  // 选择头像
  chooseAvatar: function() {
    wx.chooseImage({
      count: 1,
      sizeType: ['compressed'],
      sourceType: ['album', 'camera'],
      success: res => {
        this.setData({
          avatarUrl: res.tempFilePaths[0]
        });
      }
    });
  },

  // 切换协议同意
  toggleAgreement: function() {
    this.setData({
      agreed: !this.data.agreed
    });
  },

  // 显示用户协议
  showTerms: function() {
    wx.showModal({
      title: '用户协议',
      content: '这是智能轮椅助手应用的用户协议内容...',
      showCancel: false
    });
  },

  // 显示隐私政策
  showPrivacy: function() {
    wx.showModal({
      title: '隐私政策',
      content: '这是智能轮椅助手应用的隐私政策内容...',
      showCancel: false
    });
  },

  // 提交注册
  submitRegister: function() {
    // 重置错误信息
    this.setData({
      usernameError: '',
      passwordError: '',
      confirmPasswordError: '',
      nicknameError: '',
      errorMsg: ''
    });

    const {
      username,
      password,
      confirmPassword,
      nickname,
      avatarUrl,
      agreed
    } = this.data;

    // 校验输入
    if (!username) {
      this.setData({ usernameError: '请输入用户名' });
      return;
    }

    if (username.length < 4) {
      this.setData({ usernameError: '用户名至少需要4个字符' });
      return;
    }

    if (!nickname) {
      this.setData({ nicknameError: '请输入昵称' });
      return;
    }

    if (!password) {
      this.setData({ passwordError: '请输入密码' });
      return;
    }

    if (password.length < 6) {
      this.setData({ passwordError: '密码至少需要6个字符' });
      return;
    }

    if (!confirmPassword) {
      this.setData({ confirmPasswordError: '请确认密码' });
      return;
    }

    if (password !== confirmPassword) {
      this.setData({ confirmPasswordError: '两次输入的密码不一致' });
      return;
    }

    if (!agreed) {
      wx.showToast({
        title: '请同意用户协议和隐私政策',
        icon: 'none'
      });
      return;
    }

    // 开始注册
    this.setData({ isRegistering: true });

    // 调用API注册
    api.register({
      username: username,
      password: password,
      nickname: nickname,
      avatarUrl: avatarUrl || ''
    }).then(res => {
      if (res.code === 0) {
        // 注册成功后，直接登录
        this.doLogin(username, password);
      } else {
        // 处理错误
        this.setData({
          errorMsg: res.message || '注册失败，请稍后重试',
          isRegistering: false
        });
      }
    }).catch(err => {
      console.error('注册失败', err);
      this.setData({
        errorMsg: '网络错误，请稍后重试',
        isRegistering: false
      });
    });
  },

  // 注册成功后自动登录
  doLogin: function(username, password) {
    // 调用登录API
    api.login({
      username: username,
      password: password
    }).then(res => {
      if (res.code === 0 && res.data) {
        // 保存用户信息和token
        const userManager = require('../../utils/userManager');
        userManager.saveUserInfo(res.data.userInfo, res.data.token);

        // 显示注册成功提示
        wx.showToast({
          title: '注册并登录成功',
          icon: 'success',
          duration: 1500
        });

        // 延迟后跳转到首页
        setTimeout(() => {
          wx.reLaunch({
            url: '/pages/index/index'
          });
        }, 1500);
      } else {
        // 登录失败但注册成功
        this.setData({
          isRegistering: false
        });

        wx.showToast({
          title: '注册成功，请登录',
          icon: 'success',
          duration: 1500
        });

        // 延迟后跳转到登录页
        setTimeout(() => {
          wx.redirectTo({
            url: '/pages/login/login'
          });
        }, 1500);
      }
    }).catch(err => {
      console.error('自动登录失败', err);
      this.setData({
        isRegistering: false
      });

      // 虽然登录失败，但注册成功，跳转回登录页
      wx.showToast({
        title: '注册成功，请手动登录',
        icon: 'success',
        duration: 1500
      });

      setTimeout(() => {
        wx.redirectTo({
          url: '/pages/login/login'
        });
      }, 1500);
    });
  },

  // 跳转到登录页面
  navigateToLogin: function() {
    wx.redirectTo({
      url: '/pages/login/login'
    });
  }
})
