// pages/battery/battery.js
const app = getApp()

Page({

  /**
   * 页面的初始数据
   */
  data: {
    batteryInfo: {
      percentage: 85,
      status: '正常',
      estimatedRange: 15.6,
      chargingTime: '约2小时30分钟',
      lastChargedTime: '2025-04-18 15:30',
      cycles: 56,
      health: '良好',
      temperature: 18
    },
    powerSavingMode: false,
    alertThreshold: 20,
    isLoading: false
  },

  /**
   * 生命周期函数--监听页面加载
   */
  onLoad(options) {
    this.getBatteryInfo();

    // 初始化阈值
    const savedThreshold = app.globalData.config?.lowBatteryThreshold || 20;
    this.setData({
      alertThreshold: savedThreshold
    });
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
    this.getBatteryInfo();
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

  // 获取电池信息
  getBatteryInfo() {
    // 显示加载
    this.setData({
      isLoading: true
    });

    // 从全局数据获取电池信息
    if (app.globalData.wheelchairInfo) {
      const wheelchairInfo = app.globalData.wheelchairInfo;

      // 确定电池状态文本
      let status = '正常';
      if (wheelchairInfo.batteryStatus === 'low') {
        status = '电量不足';
      } else if (wheelchairInfo.status === 'CHARGING') {
        status = '充电中';
      } else if (wheelchairInfo.batteryStatus === 'full') {
        status = '已充满';
      }

      // 计算预计续航里程（简单估算：电量百分比 * 最大里程 / 100）
      const maxRange = 35; // 最大续航里程：20公里
      const estimatedRange = (wheelchairInfo.batteryPercentage * maxRange / 100).toFixed(1);

      this.setData({
        'batteryInfo.percentage': wheelchairInfo.batteryPercentage,
        'batteryInfo.status': status,
        'batteryInfo.estimatedRange': estimatedRange,
        'batteryInfo.temperature': 28, // 固定值
        isLoading: false
      });
    } else {
      // 如果没有全局数据，使用备用数据
      setTimeout(() => {
        const percentage = 75;

        this.setData({
          'batteryInfo.percentage': percentage,
          'batteryInfo.temperature': 28,
          'batteryInfo.estimatedRange': (percentage / 5).toFixed(1),
          isLoading: false
        });
      }, 1000);
    }
  },

  // 切换省电模式
  togglePowerSavingMode(e) {
    const powerSavingMode = e.detail.value;

    this.setData({
      powerSavingMode: powerSavingMode
    });

    wx.showToast({
      title: powerSavingMode ? '已开启省电模式' : '已关闭省电模式',
      icon: 'success'
    });
  },

  // 调整电量预警阈值
  changeAlertThreshold(e) {
    const threshold = e.detail.value;

    this.setData({
      alertThreshold: threshold
    });

    // 更新全局配置
    if (app.globalData.config) {
      app.globalData.config.lowBatteryThreshold = threshold;
    }

    // 同步更新电池状态
    this.updateBatteryStatus();
  },

  // 更新电池状态
  updateBatteryStatus() {
    if (app.globalData.wheelchairInfo) {
      const batteryPercentage = app.globalData.wheelchairInfo.batteryPercentage;
      const threshold = this.data.alertThreshold;

      let batteryStatus = 'normal';
      let status = 'ONLINE';

      if (batteryPercentage <= threshold) {
        batteryStatus = 'low';
        status = 'LOW_BATTERY';
      } else if (batteryPercentage >= 95) {
        batteryStatus = 'full';
      }

      // 更新全局电池状态
      app.globalData.wheelchairInfo.batteryStatus = batteryStatus;
      app.globalData.wheelchairInfo.status = status;

      // 如果需要，可以通知更新首页
    }
  },

  // 进入充电模式
  activateChargingMode() {
    wx.showModal({
      title: '充电模式',
      content: '确定要进入充电模式吗？这将停止所有远程控制功能，直到检测到充电结束。',
      success: (res) => {
        if (res.confirm) {
          wx.showLoading({
            title: '正在切换模式...'
          });

          // 更新全局状态为充电中
          if (app.globalData.wheelchairInfo) {
            app.globalData.wheelchairInfo.status = 'CHARGING';
            app.globalData.wheelchairInfo.lastUpdateTime = new Date().toLocaleTimeString();
          }

          // 模拟切换模式
          setTimeout(() => {
            wx.hideLoading();
            wx.showToast({
              title: '已切换至充电模式',
              icon: 'success'
            });

            // 返回上一页
            setTimeout(() => {
              wx.navigateBack();
            }, 1500);
          }, 1500);
        }
      }
    });
  },

  // 查看充电站
  findChargingStations() {
    wx.navigateTo({
      url: '/pages/route/route?mode=charging',
    });
  },

  // 电池健康检测
  checkBatteryHealth() {
    wx.showLoading({
      title: '检测中...'
    });

    // 模拟检测
    setTimeout(() => {
      wx.hideLoading();

      wx.showModal({
        title: '电池健康检测结果',
        content: '电池健康状况良好，当前健康度为92%，预计剩余寿命2.5年。建议在环境温度适宜时进行充电，避免长时间放置不用。',
        showCancel: false
      });
    }, 2000);
  }
})
