// pages/shortcuts/control/control.js
const app = getApp()

Page({
  /**
   * 页面的初始数据
   */
  data: {
    connected: true,
    currentSpeed: 3.2,
    maxSpeed: 5.0,
    speedLimit: 4.0,
    modes: [
      { id: 'normal', name: '普通模式', icon: 'normal', active: true },
      { id: 'eco', name: '省电模式', icon: 'eco', active: false },
      { id: 'sport', name: '运动模式', icon: 'sport', active: false },
      { id: 'assist', name: '辅助模式', icon: 'assist', active: false }
    ],
    controlEnabled: true
  },

  /**
   * 生命周期函数--监听页面加载
   */
  onLoad(options) {
    this.getWheelchairStatus();
  },

  /**
   * 生命周期函数--监听页面显示
   */
  onShow() {
    // 每次显示页面时更新轮椅状态
    this.getWheelchairStatus();
  },

  // 获取轮椅状态
  getWheelchairStatus() {
    // 模拟获取轮椅状态
    // 实际项目中应该从服务器获取
    // wx.request({
    //   url: app.globalData.baseUrl + '/api/wheelchair/status',
    //   method: 'GET',
    //   header: {
    //     'Authorization': 'Bearer ' + app.globalData.token
    //   },
    //   success: (res) => {
    //     if (res.statusCode === 200) {
    //       const data = res.data;
    //       this.setData({
    //         connected: data.connected,
    //         currentSpeed: data.currentSpeed,
    //         maxSpeed: data.maxSpeed,
    //         speedLimit: data.speedLimit,
    //         modes: this.data.modes.map(mode => ({
    //           ...mode,
    //           active: mode.id === data.currentMode
    //         }))
    //       });
    //     }
    //   }
    // });
  },

  // 调整速度限制
  changeSpeedLimit(e) {
    const value = e.detail.value;

    this.setData({
      speedLimit: value
    });

    // 实际项目中应该调用API设置速度限制
    // wx.request({
    //   url: app.globalData.baseUrl + '/api/wheelchair/speed-limit',
    //   method: 'POST',
    //   data: {
    //     speedLimit: value
    //   },
    //   header: {
    //     'Authorization': 'Bearer ' + app.globalData.token
    //   }
    // });
  },

  // 切换模式
  switchMode(e) {
    const modeId = e.currentTarget.dataset.mode;

    const modes = this.data.modes.map(mode => ({
      ...mode,
      active: mode.id === modeId
    }));

    this.setData({ modes });

    wx.showToast({
      title: `已切换至${modes.find(m => m.active).name}`,
      icon: 'success'
    });

    // 实际项目中应该调用API设置模式
    // wx.request({
    //   url: app.globalData.baseUrl + '/api/wheelchair/mode',
    //   method: 'POST',
    //   data: {
    //     mode: modeId
    //   },
    //   header: {
    //     'Authorization': 'Bearer ' + app.globalData.token
    //   }
    // });
  },

  // 紧急停止
  emergencyStop() {
    wx.showModal({
      title: '紧急停止',
      content: '确定要紧急停止轮椅吗？',
      confirmText: '确定停止',
      confirmColor: '#FF5252',
      success: (res) => {
        if (res.confirm) {
          wx.showLoading({
            title: '正在停止...',
          });

          // 模拟停止过程
          setTimeout(() => {
            wx.hideLoading();
            this.setData({
              currentSpeed: 0,
              controlEnabled: false
            });

            wx.showToast({
              title: '轮椅已停止',
              icon: 'success'
            });

            // 3秒后恢复控制
            setTimeout(() => {
              this.setData({
                controlEnabled: true
              });
            }, 3000);
          }, 1500);

          // 实际项目中应该调用API紧急停止
          // wx.request({
          //   url: app.globalData.baseUrl + '/api/wheelchair/emergency-stop',
          //   method: 'POST',
          //   header: {
          //     'Authorization': 'Bearer ' + app.globalData.token
          //   }
          // });
        }
      }
    });
  },

  // 重新连接
  reconnect() {
    if (this.data.connected) return;

    wx.showLoading({
      title: '正在连接...',
    });

    // 模拟连接过程
    setTimeout(() => {
      wx.hideLoading();
      this.setData({
        connected: true
      });

      wx.showToast({
        title: '已重新连接',
        icon: 'success'
      });
    }, 2000);

    // 实际项目中应该调用API重新连接
    // wx.request({
    //   url: app.globalData.baseUrl + '/api/wheelchair/reconnect',
    //   method: 'POST',
    //   header: {
    //     'Authorization': 'Bearer ' + app.globalData.token
    //   }
    // });
  }
})
