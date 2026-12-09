// pages/shortcuts/shortcuts.js
const app = getApp()
const userManager = require('../../utils/userManager')

Page({
  /**
   * 页面的初始数据
   */
  data: {
    userInfo: null,
    shortcuts: [
      { id: 'call', name: '一键呼叫', icon: '/images/emergency.png', color: '#FF5252' },
      { id: 'location', name: '位置共享', icon: '/images/location.png', color: '#4CAF50' },
      { id: 'emergency', name: '紧急求助', icon: '/images/emergency-button.png', color: '#FF9800' },
      { id: 'control', name: '轮椅控制', icon: '/images/speed.png', color: '#2196F3' }
    ]
  },

  /**
   * 生命周期函数--监听页面加载
   */
  onLoad(options) {
    this.getUserInfo();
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
    if (userInfo) {
      this.setData({
        userInfo: userInfo
      });
    }

    // 监听登录状态变化
    userManager.setLoginStatusListener((data) => {
      if (data.isLoggedIn && data.userInfo) {
        this.setData({
          userInfo: data.userInfo
        });
      } else {
        this.setData({
          userInfo: null
        });
      }
    });
  },

  // 处理快捷功能点击
  handleShortcutTap(e) {
    const id = e.currentTarget.dataset.id;

    switch(id) {
      case 'call':
        this.handleOneKeyCall();
        break;
      case 'location':
        this.handleLocationShare();
        break;
      case 'emergency':
        this.navigateToEmergency();
        break;
      case 'control':
        this.navigateToControl();
        break;
    }
  },

  // 一键呼叫功能
  handleOneKeyCall() {
    wx.showModal({
      title: '一键呼叫',
      content: '确定要呼叫紧急联系人吗？',
      confirmText: '确定呼叫',
      confirmColor: '#FF5252',
      success: (res) => {
        if (res.confirm) {
          // 模拟呼叫过程
          wx.showLoading({
            title: '正在呼叫...',
          });

          setTimeout(() => {
            wx.hideLoading();
            wx.showToast({
              title: '呼叫成功',
              icon: 'success'
            });

            // 实际项目中应该调用拨打电话API
            // wx.makePhoneCall({
            //   phoneNumber: '紧急联系人电话'
            // });
          }, 1500);
        }
      }
    });
  },

  // 位置共享功能
  handleLocationShare() {
    wx.showLoading({
      title: '获取位置中...'
    });

    const mapService = require('../../utils/mapService');

    mapService.getCurrentLocation({
      success: (res) => {
        const latitude = res.latitude;
        const longitude = res.longitude;

        // 获取地址信息
        mapService.getAddressByLocation({
          latitude: latitude,
          longitude: longitude,
          success: (addressInfo) => {
            wx.hideLoading();
            const address = addressInfo.address;

            // 分享位置
            wx.showModal({
              title: '分享位置',
              content: `确定分享当前位置？\n${address}`,
              success: (res) => {
                if (res.confirm) {
                  // 实际应用中应该调用API发送位置
                  // wx.request({
                  //   url: app.globalData.baseUrl + '/api/location/share',
                  //   method: 'POST',
                  //   data: {
                  //     latitude: latitude,
                  //     longitude: longitude
                  //   }
                  // });

                  wx.showToast({
                    title: '位置已分享',
                    icon: 'success'
                  });
                }
              }
            });
          },
          fail: (err) => {
            wx.hideLoading();
            console.error('获取地址信息失败', err);
            wx.showToast({
              title: '获取地址信息失败',
              icon: 'none'
            });
          }
        });
      },
      fail: (err) => {
        wx.hideLoading();
        console.error('获取位置失败', err);
        wx.showToast({
          title: '获取位置失败',
          icon: 'none'
        });
      }
    });
  },

  // 跳转到紧急求助页面
  navigateToEmergency() {
    wx.switchTab({
      url: '/pages/emergency/emergency'
    });
  },

  // 跳转到轮椅控制页面
  navigateToControl() {
    wx.switchTab({
      url: '/pages/monitor/monitor'
    });
  },

  /**
   * 用户点击右上角分享
   */
  onShareAppMessage() {
    return {
      title: '智能轮椅助手快捷功能',
      path: '/pages/shortcuts/shortcuts'
    };
  }
})
