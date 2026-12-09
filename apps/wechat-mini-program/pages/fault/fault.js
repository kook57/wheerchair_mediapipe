// pages/fault/fault.js
const app = getApp();

Page({

  /**
   * 页面的初始数据
   */
  data: {
    systemStatus: {
      statusClass: 'normal',
      statusText: '正常',
      description: '所有系统正常运行中'
    },
    lastCheckTime: '加载中...',

    // 故障列表
    faults: [],

    // 系统诊断数据
    diagnostics: {
      battery: {
        status: '正常',
        voltage: 24.5,
        current: 0.8,
        temperature: 28
      },
      motor: {
        status: '正常',
        leftRPM: 0,
        rightRPM: 0,
        temperature: 32
      },
      controller: {
        status: '正常',
        cpuTemp: 38,
        signalStrength: 87,
        latency: 120
      },
      sensors: {
        status: '正常',
        gpsStatus: '正常',
        gyroStatus: '正常',
        proximityStatus: '正常'
      }
    },

    isLoading: false
  },

  /**
   * 生命周期函数--监听页面加载
   */
  onLoad: function (options) {
    this.refreshDiagnostics();
  },

  /**
   * 生命周期函数--监听页面初次渲染完成
   */
  onReady() {

  },

  /**
   * 生命周期函数--监听页面显示
   */
  onShow: function() {
    // 每次显示页面时检查是否需要刷新
    const lastCheckTime = wx.getStorageSync('lastDiagnosticCheck');
    if (lastCheckTime) {
      const now = new Date();
      const lastCheck = new Date(lastCheckTime);

      // 如果上次检查是在10分钟前，则自动刷新
      if ((now - lastCheck) > 10 * 60 * 1000) {
        this.refreshDiagnostics();
      } else {
        this.setData({
          lastCheckTime: this.formatTime(lastCheck)
        });
      }
    } else {
      this.refreshDiagnostics();
    }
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

  // 刷新诊断数据
  refreshDiagnostics: function() {
    if (this.data.isLoading) return;

    this.setData({
      isLoading: true
    });

    wx.showLoading({
      title: '诊断中...'
    });

    // 模拟诊断过程
    setTimeout(() => {
      // 清空所有故障，确保系统显示为正常
      this.setData({
        faults: []
      });

      // 设置健康的诊断数据
      this.generateHealthyDiagnosticData();

      // 更新系统状态为正常
      this.setData({
        systemStatus: {
          statusClass: 'normal',
          statusText: '正常',
          description: '所有系统正常运行中'
        }
      });

      // 记录最后检查时间
      const now = new Date();
      wx.setStorageSync('lastDiagnosticCheck', now);

      this.setData({
        lastCheckTime: this.formatTime(now),
        isLoading: false
      });

      wx.hideLoading();

      wx.showToast({
        title: '系统运行正常',
        icon: 'success',
        duration: 2000
      });
    }, 2000);
  },

  // 生成健康的诊断数据
  generateHealthyDiagnosticData: function() {
    // 设置所有系统为正常状态
    this.setData({
      'diagnostics.battery': {
        status: '正常',
        voltage: 25.2,
        current: 0.5,
        temperature: 27
      },
      'diagnostics.motor': {
        status: '正常',
        leftRPM: 0,
        rightRPM: 0,
        temperature: 30
      },
      'diagnostics.controller': {
        status: '正常',
        cpuTemp: 36,
        signalStrength: 92,
        latency: 80
      },
      'diagnostics.sensors': {
        status: '正常',
        gpsStatus: '正常',
        gyroStatus: '正常',
        proximityStatus: '正常'
      }
    });
  },

  // 格式化时间
  formatTime: function(date) {
    const year = date.getFullYear();
    const month = date.getMonth() + 1;
    const day = date.getDate();
    const hour = date.getHours();
    const minute = date.getMinutes();

    return `${year}/${month}/${day} ${hour}:${minute < 10 ? '0' + minute : minute}`;
  },

  // 获取状态类
  getStatusClass: function(status) {
    if (status === '正常') return 'normal';
    if (status === '注意') return 'warning';
    if (status === '异常') return 'error';
    return '';
  },

  // 处理故障
  handleFault: function(e) {
    const faultId = e.currentTarget.dataset.id;

    // 找到对应的故障
    const faultIndex = this.data.faults.findIndex(item => item.id === faultId);

    if (faultIndex !== -1) {
      // 显示处理中提示
      wx.showLoading({
        title: '处理中...'
      });

      // 模拟处理过程
      setTimeout(() => {
        // 移除已处理的故障
        const faults = [...this.data.faults];
        faults.splice(faultIndex, 1);

        this.setData({
          faults: faults
        });

        // 如果所有故障都已处理，更新系统状态
        if (faults.length === 0) {
          this.setData({
            systemStatus: {
              statusClass: 'normal',
              statusText: '正常',
              description: '所有系统正常运行中'
            }
          });
        }

        wx.hideLoading();

        wx.showToast({
          title: '故障已处理',
          icon: 'success'
        });
      }, 1500);
    }
  },

  // 查看历史报告
  showReportHistory: function() {
    wx.showToast({
      title: '暂无历史报告',
      icon: 'none'
    });
  },

  // 联系技术员
  contactTechnician: function() {
    wx.showModal({
      title: '联系技术支持',
      content: '是否拨打技术支持电话：400-123-4567？',
      success(res) {
        if (res.confirm) {
          wx.makePhoneCall({
            phoneNumber: '4001234567',
            fail() {
              wx.showToast({
                title: '拨号失败',
                icon: 'none'
              });
            }
          });
        }
      }
    });
  }
})
