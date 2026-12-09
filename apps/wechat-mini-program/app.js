// 小程序展示账号资料和轮椅演示数据，账号请求发往配置的 Java 服务。
const api = require('./utils/api');
App({
  onLaunch: function() {
    // 初始化全局数据
    this.globalData = {
      userInfo: null,
      isLoggedIn: false,
      token: null,
      systemInfo: null,

      // 设备连接状态（全局共享）
      wheelchairInfo: {
        connectionStatus: 'connected', // 固定为已连接
        batteryPercentage: 76,
        estimatedRange: '26.6公里',
        currentSpeed: '0.0',
        status: 'ONLINE', // ONLINE, OFFLINE, LOW_BATTERY
        lastUpdateTime: new Date(),
        deviceId: 'WC-20230001'
      },

      // 系统配置
      config: {
        lowBatteryThreshold: 20,
        speedLimit: 5.0,
        themeColor: '#0078D7'
      },

      // 设备连接状态回调函数
      onWheelchairConnectionStatusChange: null,

      // 登录状态回调函数
      loginStatusCallback: null
    };

    // 获取系统信息
    wx.getSystemInfo({
      success: res => {
        this.globalData.systemInfo = res;
      }
    });

    // 检查是否已登录
    const userInfo = wx.getStorageSync('userInfo');
    const token = wx.getStorageSync('token');

    if (userInfo && token) {
      this.globalData.userInfo = userInfo;
      this.globalData.isLoggedIn = true;
      this.globalData.token = token;

      // 验证token有效性
      this.checkTokenValid(token);
    }
  },

  // 页面不存在时重定向
  onPageNotFound: function(res) {
    wx.redirectTo({
      url: '/pages/login/login'
    });
  },

  // 检查Token有效性
  checkTokenValid: function(token) {
    api.getUserInfo(token).then(res => {
      if (this.globalData.token !== token) return;
      if (res.code === 401) this.clearLoginStatus();
      if (res.code === 0) {
        this.globalData.userInfo = res.data;
        wx.setStorageSync('userInfo', res.data);
      }
    }).catch(err => console.warn(err.message));
  },

  // 清除登录状态
  clearLoginStatus: function() {
    this.globalData.isLoggedIn = false;
    this.globalData.userInfo = null;
    this.globalData.token = null;
    wx.removeStorageSync('userInfo');
    wx.removeStorageSync('token');

    // 触发登录状态回调
    if (this.globalData.loginStatusCallback) {
      this.globalData.loginStatusCallback({
        isLoggedIn: false,
        userInfo: null
      });
    }

    // 重定向到登录页面
    wx.reLaunch({
      url: '/pages/login/login'
    });
  },

  // 设置用户登录状态监听
  watchLoginStatus: function(callback) {
    this.globalData.loginStatusCallback = callback;

    // 立即触发一次当前状态
    if (callback) {
      callback({
        isLoggedIn: this.globalData.isLoggedIn,
        userInfo: this.globalData.userInfo
      });
    }
  },

  // 设置轮椅连接状态监听
  watchWheelchairConnection: function(callback) {
    this.globalData.onWheelchairConnectionStatusChange = callback;
  },

  // 更新轮椅连接状态
  updateWheelchairStatus: function(status) {
    // 更新全局状态
    this.globalData.wheelchairInfo.connectionStatus = status;
    this.globalData.wheelchairInfo.lastUpdateTime = new Date();

    // 触发回调
    if (this.globalData.onWheelchairConnectionStatusChange) {
      this.globalData.onWheelchairConnectionStatusChange(this.globalData.wheelchairInfo);
    }
  },

  // 获取天气信息
  getWeatherInfo: function(callback) {
    // 模拟获取天气信息，实际应用中应该调用天气API
    setTimeout(() => {
      const weatherData = {
        weatherAlerts: [],
        weatherImpacts: {
          travel: '今日天气良好，适合外出',
          health: '温度适宜，湿度正常'
        },
        current: {
          temperature: 25,
          condition: '晴',
          humidity: 65,
          windDirection: '东南风',
          windSpeed: '2级'
        }
      };

      if (callback && typeof callback === 'function') {
        callback(weatherData);
      }
    }, 500);
  }
})
