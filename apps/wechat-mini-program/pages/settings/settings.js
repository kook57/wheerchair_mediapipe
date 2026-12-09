// pages/settings/settings.js
const app = getApp()
const userManager = require('../../utils/userManager')

Page({

  /**
   * 页面的初始数据
   */
  data: {
    userInfo: null,
    deviceInfo: {
      deviceId: 'WC-20250001',
      deviceName: '智能轮椅',
      bindTime: '2025-5-01',
      status: '模拟设备'
    },
    systemSettings: [
      { id: 'notification', name: '消息通知', value: true },
      { id: 'autoLogin', name: '自动登录', value: true },
      { id: 'locationShare', name: '位置共享', value: true },
      { id: 'darkMode', name: '深色模式', value: false },
      { id: 'soundEffect', name: '声音效果', value: true }
    ],
    showLogoutModal: false,
    showUnbindModal: false,
    isLoggedIn: false  // 添加登录状态标记
  },

  /**
   * 生命周期函数--监听页面加载
   */
  onLoad(options) {
    this.getUserInfo();
    const storedSettings = wx.getStorageSync('systemSettings');
    if (Array.isArray(storedSettings)) this.setData({ systemSettings: storedSettings });
  },

  /**
   * 生命周期函数--监听页面显示
   */
  onShow() {
    // 每次显示页面时更新用户信息
    this.getUserInfo();
  },

  // 获取用户信息
  getUserInfo() {
    const userInfo = userManager.getUserInfo();
    const isLoggedIn = userManager.isLoggedIn(); // 检查登录状态

    this.setData({
      userInfo: userInfo,
      isLoggedIn: isLoggedIn // 设置登录状态
    });

    // 监听登录状态变化
    userManager.setLoginStatusListener((data) => {
      if (data.isLoggedIn && data.userInfo) {
        this.setData({
          userInfo: data.userInfo,
          isLoggedIn: true
        });
      } else {
        this.setData({
          userInfo: null,
          isLoggedIn: false
        });
      }
    });
  },

  // 获取设备信息
  getDeviceInfo() {
    const token = app.globalData.token;
    if (!token) return;

    // 实际项目中应该调用API获取设备信息
    // 这里使用模拟数据
    // wx.request({
    //   url: app.globalData.baseUrl + '/api/device/info',
    //   method: 'GET',
    //   header: {
    //     'Authorization': 'Bearer ' + token
    //   },
    //   success: (res) => {
    //     if (res.statusCode === 200) {
    //       this.setData({
    //         deviceInfo: res.data
    //       });
    //     }
    //   }
    // });
  },

  handleProfileTap() {
    const url = this.data.isLoggedIn ? '/pages/edit-profile/edit-profile' : '/pages/login/login';
    wx.navigateTo({ url });
  },

  handleLoginTap() {
    wx.navigateTo({ url: '/pages/login/login' });
  },

  // 切换系统设置开关
  toggleSetting(e) {
    const index = e.currentTarget.dataset.index;
    const key = `systemSettings[${index}].value`;

    this.setData({
      [key]: !this.data.systemSettings[index].value
    });

    // 保存设置到本地存储
    wx.setStorageSync('systemSettings', this.data.systemSettings);

    // 实际项目中应该调用API保存设置
    // wx.request({
    //   url: app.globalData.baseUrl + '/api/settings/update',
    //   method: 'POST',
    //   data: {
    //     settingId: this.data.systemSettings[index].id,
    //     value: this.data.systemSettings[index].value
    //   },
    //   header: {
    //     'Authorization': 'Bearer ' + app.globalData.token
    //   }
    // });
  },

  // 绑定新设备
  bindNewDevice() {
    wx.scanCode({
      success: (res) => {
        wx.showLoading({
          title: '正在绑定设备...'
        });

        // 模拟绑定过程
        setTimeout(() => {
          wx.hideLoading();
          wx.showToast({
            title: '设备绑定成功',
            icon: 'success'
          });

          // 更新设备信息
          this.setData({
            'deviceInfo.deviceId': 'WC-' + Math.floor(Math.random() * 1000000),
            'deviceInfo.deviceName': '智能轮椅-' + Math.floor(Math.random() * 100),
            'deviceInfo.bindTime': new Date().toISOString().split('T')[0],
            'deviceInfo.status': '已连接'
          });
        }, 2000);

        // 实际项目中应该调用API绑定设备
        // wx.request({
        //   url: app.globalData.baseUrl + '/api/device/bind',
        //   method: 'POST',
        //   data: {
        //     qrCode: res.result
        //   },
        //   header: {
        //     'Authorization': 'Bearer ' + app.globalData.token
        //   },
        //   success: (res) => {
        //     wx.hideLoading();
        //     if (res.statusCode === 200) {
        //       wx.showToast({
        //         title: '设备绑定成功',
        //         icon: 'success'
        //       });
        //
        //       // 更新设备信息
        //       this.getDeviceInfo();
        //     } else {
        //       wx.showToast({
        //         title: res.data.message || '绑定失败',
        //         icon: 'none'
        //       });
        //     }
        //   },
        //   fail: () => {
        //     wx.hideLoading();
        //     wx.showToast({
        //       title: '网络错误，请重试',
        //       icon: 'none'
        //     });
        //   }
        // });
      },
      fail: () => {
        wx.showToast({
          title: '扫码失败，请重试',
          icon: 'none'
        });
      }
    });
  },

  // 显示解绑设备确认框
  showUnbindConfirm() {
    this.setData({
      showUnbindModal: true
    });
  },

  // 关闭解绑设备确认框
  closeUnbindModal() {
    this.setData({
      showUnbindModal: false
    });
  },

  // 解绑设备
  unbindDevice() {
    this.closeUnbindModal();

    wx.showLoading({
      title: '正在解绑设备...'
    });

    // 模拟解绑过程
    setTimeout(() => {
      wx.hideLoading();
      wx.showToast({
        title: '设备已解绑',
        icon: 'success'
      });

      // 清空设备信息
      this.setData({
        'deviceInfo.deviceId': '',
        'deviceInfo.deviceName': '未绑定设备',
        'deviceInfo.bindTime': '',
        'deviceInfo.status': '未连接'
      });
    }, 1500);

    // 实际项目中应该调用API解绑设备
    // wx.request({
    //   url: app.globalData.baseUrl + '/api/device/unbind',
    //   method: 'POST',
    //   data: {
    //     deviceId: this.data.deviceInfo.deviceId
    //   },
    //   header: {
    //     'Authorization': 'Bearer ' + app.globalData.token
    //   },
    //   success: (res) => {
    //     wx.hideLoading();
    //     if (res.statusCode === 200) {
    //       wx.showToast({
    //         title: '设备已解绑',
    //         icon: 'success'
    //       });
    //
    //       // 更新设备信息
    //       this.getDeviceInfo();
    //     } else {
    //       wx.showToast({
    //         title: res.data.message || '解绑失败',
    //         icon: 'none'
    //       });
    //     }
    //   },
    //   fail: () => {
    //     wx.hideLoading();
    //     wx.showToast({
    //       title: '网络错误，请重试',
    //       icon: 'none'
    //     });
    //   }
    // });
  },

  // 导航到关于我们页面
  navigateToAbout() {
    wx.showModal({ title: '智能轮椅助手', content: '本地演示版', showCancel: false });
  },

  navigateToFeedback() {
    wx.showModal({ title: '本地反馈', editable: true, placeholderText: '输入反馈', success: res => {
      if (res.confirm && res.content && res.content.trim()) {
        const entries = wx.getStorageSync('localFeedback') || [];
        wx.setStorageSync('localFeedback', [...entries, { content: res.content.trim(), time: Date.now() }]);
        wx.showToast({ title: '已保存在本机' });
      }
    }});
  },

  // 清除缓存
  clearCache() {
    wx.showLoading({
      title: '正在清除缓存...'
    });

    // 模拟清除过程
    setTimeout(() => {
      // 只清除非关键数据
      const keysToKeep = ['userInfo', 'token', 'username', 'emergencyContacts', 'previewFences', 'previewFenceSettings', 'weatherSettings', 'homeLocation', 'savedLocations', 'systemSettings', 'localFeedback', 'openedLocalPreview'];
      const allKeys = wx.getStorageInfoSync().keys;

      allKeys.forEach(key => {
        if (!keysToKeep.includes(key)) {
          wx.removeStorageSync(key);
        }
      });

      wx.hideLoading();
      wx.showToast({
        title: '缓存已清除',
        icon: 'success'
      });
    }, 1000);
  },

  // 显示退出登录确认框
  showLogoutConfirm() {
    this.setData({
      showLogoutModal: true
    });
  },

  // 关闭退出登录确认框
  closeLogoutModal() {
    this.setData({
      showLogoutModal: false
    });
  },

  // 退出登录
  logout() {
    this.closeLogoutModal();
    userManager.clearUserInfo();
    wx.reLaunch({
      url: '/pages/login/login',
      success: () => wx.showToast({ title: '已退出登录', icon: 'success' })
    });
  },

  /**
   * 用户点击右上角分享
   */
  onShareAppMessage() {
    return {
      title: '智能轮椅助手',
      path: '/pages/index/index'
    }
  }
})
