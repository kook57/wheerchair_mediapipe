const { weatherApi } = require('../../runtime.config');
const weatherService = require('../../utils/weatherService');

Page({
  data: {
    // 轮椅状态
    wheelchairStatus: {
      statusClass: 'normal',
      statusText: '正常',
      battery: 76,
      speed: 0,
      distance: 0,
      estimatedRange: 26.6,
      updateTime: '加载中...'
    },
    // 电池警告
    batteryAlert: {
      show: false,
      title: '电池电量不足',
      message: '当前电量过低，请尽快充电'
    },
    // 天气数据
    weather: {
      location: '定位中...',
      temperature: '--',
      code: '4', // 多云
      humidity: '--',
      wind_scale: '--',
      pressure: '--'
    }
  },

  onShow: function() {
    // 每次显示页面时检查登录状态
    this.checkLoginStatus();
  },

  // 检查登录状态
  checkLoginStatus: function() {
    const userManager = require('../../utils/userManager');
    if (!userManager.isLoggedIn()) {
      wx.reLaunch({
        url: '/pages/login/login'
      });
      return;
    }

    // 已登录，加载页面数据
    this.setFixedWheelchairStatus();
    this.loadWeatherData();
  },

  // 设置固定的轮椅状态数据
  setFixedWheelchairStatus: function() {
    // 使用固定数据
    const batteryLevel = 76;  // 固定电量为76%
    const speed = 0;  // 固定速度为0
    const distance = 0;  // 固定行驶里程为0

    // 根据100%电量续航35公里计算当前续航里程
    const estimatedRange = parseFloat(((batteryLevel / 100) * 35).toFixed(1));

    // 状态判断
    let statusClass = 'normal';
    let statusText = '正常';

    // 获取当前时间
    const now = new Date();
    const hours = now.getHours().toString().padStart(2, '0');
    const minutes = now.getMinutes().toString().padStart(2, '0');
    const timeString = `${hours}:${minutes}`;

    // 更新页面数据
    this.setData({
      'wheelchairStatus.statusClass': statusClass,
      'wheelchairStatus.statusText': statusText,
      'wheelchairStatus.battery': batteryLevel,
      'wheelchairStatus.speed': speed,
      'wheelchairStatus.distance': distance,
      'wheelchairStatus.estimatedRange': estimatedRange,
      'wheelchairStatus.updateTime': timeString,
      'batteryAlert.show': false
    });
  },

  // 关闭电池警告
  closeBatteryAlert: function() {
    this.setData({
      'batteryAlert.show': false
    });
  },

  // 加载天气数据
  async loadWeatherData() {
    if (!weatherApi) {
      this.setData({ weather: { location: '贵阳 · 演示', temperature: 23, code: '4', humidity: 87, wind_scale: 3, pressure: 1015 } });
      return;
    }
    try {
      const options = await weatherService.weatherLocation();
      const weather = await weatherService.loadLiveWeather(options);
      this.setData({ weather });
    } catch (error) {
      this.setData({ weather: { location: error.message, temperature: '--', humidity: '--', wind_scale: '--', pressure: '--' } });
    }
  },

  // 页面跳转
  navigateTo: function(e) {
    const url = e.currentTarget.dataset.url;
    wx.navigateTo({
      url: url
    });
  }
});
