// 首页JS
const mapService = require('../../utils/mapService');
const weatherService = require('../../utils/weatherService');

Page({
  data: {
    location: '贵州师范学院',
    locationDetail: '', // 详细位置信息
    longitude: 106.6711,
    latitude: 26.6343,
    deviceInfo: {
      batteryPercent: 85,
      status: '正常',
      lastUpdate: '2023-08-05 15:30'
    },
    isGettingLocation: false,
    // 天气信息
    weather: {
      temperature: '25°C',
      condition: '晴',
      humidity: '65%',
      wind: '东风3级',
      icon: '/images/weather.png'
    },
    // 加载状态
    isLoading: {
      location: false,
      weather: false
    }
  },

  onLoad: function() {
    // 页面加载时执行
    this.getCurrentLocation();
    // 获取天气信息
    this.getWeatherInfo();
  },

  onShow: function() {
    // 页面显示时更新位置信息
    this.getCurrentLocation();
  },

  // 获取当前位置
  getCurrentLocation: function() {
    this.setData({
      'isLoading.location': true
    });

    mapService.getCurrentLocation({
      success: (res) => {
        this.setData({
          latitude: res.latitude,
          longitude: res.longitude
        });

        // 根据经纬度获取地址信息
        this.getAddressByLocation(res.latitude, res.longitude);

        // 更新天气信息
        this.getWeatherInfo();
      },
      fail: (err) => {
        console.error('获取位置失败', err);
        wx.showToast({
          title: '获取位置失败',
          icon: 'none'
        });
        this.setData({
          'isLoading.location': false
        });
      }
    });
  },

  // 根据经纬度获取地址信息
  getAddressByLocation: function(latitude, longitude) {
    mapService.getAddressByLocation({
      latitude: latitude,
      longitude: longitude,
      success: (addressInfo) => {
        console.log('获取地址信息成功', addressInfo);

        // 更新位置信息
        this.setData({
          location: addressInfo.address,
          locationDetail: `${addressInfo.province}${addressInfo.city}${addressInfo.district}${addressInfo.street}${addressInfo.streetNumber}`,
          'isLoading.location': false
        });
      },
      fail: (err) => {
        console.error('获取地址信息失败', err);
        this.setData({
          'isLoading.location': false
        });
      }
    });
  },

  // 获取天气信息
  getWeatherInfo: function() {
    this.setData({
      'isLoading.weather': true
    });

    weatherService.getWeather({
      latitude: this.data.latitude,
      longitude: this.data.longitude,
      success: (weatherData) => {
        // 更新天气信息
        this.setData({
          weather: {
            temperature: weatherData.temperature + '°C',
            condition: weatherData.condition,
            humidity: weatherData.humidity + '%',
            wind: weatherData.windDirection + weatherData.windForce,
            icon: weatherData.conditionIcon || '/images/weather.png'
          },
          'isLoading.weather': false
        });
      },
      fail: (err) => {
        console.error('获取天气信息失败', err);
        this.setData({
          'isLoading.weather': false
        });
      }
    });

    // 获取天气预警
    weatherService.getWeatherAlert({
      latitude: this.data.latitude,
      longitude: this.data.longitude,
      success: (alertData) => {
        if (alertData.has_alert) {
          // 有预警信息，可以显示提示
          console.log('有天气预警信息', alertData.alerts);

          // 如果需要，可以显示预警提示
          if (alertData.alerts.length > 0) {
            wx.showModal({
              title: alertData.alerts[0].title,
              content: alertData.alerts[0].content,
              showCancel: false
            });
          }
        }
      }
    });
  },

  // 点击刷新位置和天气
  refreshData: function() {
    this.getCurrentLocation();
  },

  navigateToMonitor: function() {
    wx.switchTab({
      url: '/pages/monitor/monitor'
    });
  },

  navigateToRoute: function() {
    wx.switchTab({
      url: '/pages/route/route'
    });
  },

  navigateToEmergency: function() {
    wx.switchTab({
      url: '/pages/emergency/emergency'
    });
  },

  // 点击天气跳转到天气页面
  navigateToWeather: function() {
    wx.navigateTo({
      url: '/pages/weather/weather'
    });
  }
});
