const app = getApp()

Page({
  /**
   * 页面的初始数据
   */
  data: {
    userInfo: {
      name: '张三',
      age: 68,
      gender: '男'
    },
    vitalSigns: {
      heartRate: 78,
      bloodPressure: '128/85',
      bodyTemperature: 36.5,
      oxygenSaturation: 98
    },
    activityData: {
      dailyDistance: 2.5,
      duration: 95,
      calories: 120
    },
    postureStat: {
      normal: 85,
      slouching: 10,
      tilting: 5
    },
    fatigueLevel: 2, // 1-低，2-中，3-高
    timeElapsed: '01:25:30',
    isMonitoring: true,
    lastUpdate: '2023-08-05 15:30',
    healthTips: [
      '每隔30分钟建议休息5分钟，避免长时间保持同一姿势',
      '监测到您的心率偏高，建议放松休息',
      '今日活动量较低，建议适当增加活动时间'
    ]
  },

  /**
   * 生命周期函数--监听页面加载
   */
  onLoad(options) {
    this.getHealthData();
    this.startMonitoring();
  },

  /**
   * 生命周期函数--监听页面显示
   */
  onShow() {
    // 页面显示时更新健康数据
    this.getHealthData();
  },

  /**
   * 生命周期函数--监听页面卸载
   */
  onUnload() {
    // 页面卸载时停止监测
    this.stopMonitoring();
  },

  // 获取健康数据
  getHealthData() {
    // 模拟从服务器获取数据
    wx.showLoading({
      title: '加载健康数据...'
    });

    setTimeout(() => {
      wx.hideLoading();

      // 随机波动数据，模拟实时监测
      this.setData({
        'vitalSigns.heartRate': Math.floor(75 + Math.random() * 10),
        'vitalSigns.oxygenSaturation': Math.floor(97 + Math.random() * 3)
      });
    }, 1000);
  },

  // 开始健康监测
  startMonitoring() {
    // 启动定时器，模拟实时监测
    this.monitoringTimer = setInterval(() => {
      // 更新监测时间
      const currentTime = this.data.timeElapsed.split(':');
      let hours = parseInt(currentTime[0]);
      let minutes = parseInt(currentTime[1]);
      let seconds = parseInt(currentTime[2]);

      seconds++;
      if (seconds >= 60) {
        seconds = 0;
        minutes++;
        if (minutes >= 60) {
          minutes = 0;
          hours++;
        }
      }

      const timeString =
        (hours < 10 ? '0' + hours : hours) + ':' +
        (minutes < 10 ? '0' + minutes : minutes) + ':' +
        (seconds < 10 ? '0' + seconds : seconds);

      // 随机波动生命体征，模拟实时变化
      const heartRate = Math.floor(75 + Math.random() * 10);
      const oxygenSaturation = Math.floor(97 + Math.random() * 3);

      this.setData({
        timeElapsed: timeString,
        'vitalSigns.heartRate': heartRate,
        'vitalSigns.oxygenSaturation': oxygenSaturation,
        lastUpdate: this.formatCurrentTime()
      });

      // 检查异常情况
      this.checkAbnormalVitalSigns(heartRate, oxygenSaturation);

    }, 1000);
  },

  // 停止健康监测
  stopMonitoring() {
    if (this.monitoringTimer) {
      clearInterval(this.monitoringTimer);
      this.monitoringTimer = null;

      this.setData({
        isMonitoring: false
      });
    }
  },

  // 切换监测状态
  toggleMonitoring() {
    if (this.data.isMonitoring) {
      this.stopMonitoring();
    } else {
      this.startMonitoring();
      this.setData({
        isMonitoring: true
      });
    }
  },

  // 格式化当前时间
  formatCurrentTime() {
    const now = new Date();
    const year = now.getFullYear();
    const month = (now.getMonth() + 1).toString().padStart(2, '0');
    const day = now.getDate().toString().padStart(2, '0');
    const hour = now.getHours().toString().padStart(2, '0');
    const minute = now.getMinutes().toString().padStart(2, '0');

    return `${year}-${month}-${day} ${hour}:${minute}`;
  },

  // 检查异常生命体征
  checkAbnormalVitalSigns(heartRate, oxygenSaturation) {
    // 心率过高或血氧过低时发出警告
    if (heartRate > 100 || oxygenSaturation < 95) {
      // 避免重复提醒
      if (!this.abnormalAlertShown) {
        this.abnormalAlertShown = true;

        wx.showModal({
          title: '健康警告',
          content: heartRate > 100 ?
                  '检测到心率过高，请保持放松，若持续异常请联系医生。' :
                  '检测到血氧偏低，请保持良好呼吸，若持续异常请联系医生。',
          showCancel: false,
          success: () => {
            // 5分钟后才能再次提醒
            setTimeout(() => {
              this.abnormalAlertShown = false;
            }, 5 * 60 * 1000);
          }
        });
      }
    }
  },

  // 联系医疗服务
  contactMedicalService() {
    wx.showModal({
      title: '医疗服务',
      content: '是否联系医疗服务热线？',
      success: (res) => {
        if (res.confirm) {
          wx.makePhoneCall({
            phoneNumber: '120',
            fail: () => {
              wx.showToast({
                title: '拨打电话失败',
                icon: 'none'
              });
            }
          });
        }
      }
    });
  }
})
