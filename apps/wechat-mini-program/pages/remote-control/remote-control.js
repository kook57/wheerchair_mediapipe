// pages/remote-control/remote-control.js
const app = getApp();

Page({

  /**
   * 页面的初始数据
   */
  data: {
    connected: false,
    wheelchairId: 'WC20240001',
    signalStrength: 0,
    latency: 0,

    // 控制状态
    speed: 0.0, // 当前速度（km/h）
    cameraOn: false,
    lightOn: false,
    videoUrl: '',

    // 移动控制
    currentDirection: '',
    isMoving: false,
    moveInterval: null,

    // 控制模式
    controlMode: 'manual', // 'manual' 手动模式 或 'eyetracking' 眼动模式
    isEyeTrackingCalibrated: false,
    eyeTrackingStatus: '未激活',
    eyeTrackingActive: false,
    deviceStatus: {
      name: "智能轮椅-A201",
      batteryLevel: 85,
      signalStrength: "良好",
      lastConnect: "2023-06-01 14:30"
    },
    streamUrl: "",
    deviceConnected: false,
    cameraActive: false,
    isEmergencyStopped: false,
    showCalibrationModal: false,
  },

  /**
   * 生命周期函数--监听页面加载
   */
  onLoad: function (options) {
    // 如果有传入的轮椅ID，则自动连接
    if (options.id) {
      this.setData({
        wheelchairId: options.id
      });
      this.connectToWheelchair();
    }

    // 同步全局电量数据
    this.syncBatteryInfo();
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
    // 每次显示页面时同步电量数据
    this.syncBatteryInfo();
  },

  /**
   * 生命周期函数--监听页面隐藏
   */
  onHide() {

  },

  /**
   * 生命周期函数--监听页面卸载
   */
  onUnload: function () {
    // 清除移动控制的定时器
    if (this.data.moveInterval) {
      clearInterval(this.data.moveInterval);
    }

    // 断开连接
    if (this.data.connected) {
      this.disconnectWheelchair();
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

  // 切换连接状态
  toggleConnection: function() {
    if (this.data.connected) {
      this.disconnectWheelchair();
    } else {
      this.connectToWheelchair();
    }
  },

  // 连接到轮椅
  connectToWheelchair: function() {
    wx.showLoading({
      title: '正在连接...'
    });

    // 模拟连接过程，实际应该是通过WebSocket或其他方式连接到轮椅
    setTimeout(() => {
      wx.hideLoading();

      // 同步全局电量数据
      this.syncBatteryInfo();

      // 模拟连接成功
      this.setData({
        connected: true,
        signalStrength: Math.floor(70 + Math.random() * 30),
        latency: Math.floor(50 + Math.random() * 100)
      });

      wx.showToast({
        title: '连接成功',
        icon: 'success'
      });

      // 启动信号强度更新定时器
      this.startSignalUpdates();

    }, 1500);
  },

  // 断开轮椅连接
  disconnectWheelchair: function() {
    wx.showLoading({
      title: '断开连接...'
    });

    // 模拟断开连接过程
    setTimeout(() => {
      wx.hideLoading();

      // 清除任何活动状态
      if (this.data.cameraOn) {
        this.toggleCamera();
      }

      if (this.data.lightOn) {
        this.setData({
          lightOn: false
        });
      }

      // 停止所有移动
      this.stopMove();

      // 更新连接状态
      this.setData({
        connected: false,
        signalStrength: 0,
        latency: 0
      });

      wx.showToast({
        title: '已断开连接',
        icon: 'none'
      });
    }, 1000);
  },

  // 开始信号强度更新
  startSignalUpdates: function() {
    // 每5秒更新一次信号强度，模拟真实情况
    this.signalTimer = setInterval(() => {
      if (this.data.connected) {
        this.setData({
          signalStrength: Math.floor(70 + Math.random() * 30),
          latency: Math.floor(50 + Math.random() * 100)
        });

        // 同步电量信息
        this.syncBatteryInfo();
      } else {
        clearInterval(this.signalTimer);
      }
    }, 5000);
  },

  // 同步全局电量数据
  syncBatteryInfo: function() {
    const app = getApp();
    if (app.globalData && app.globalData.wheelchairInfo) {
      const wheelchairInfo = app.globalData.wheelchairInfo;

      // 更新设备状态信息
      this.setData({
        'deviceStatus.batteryLevel': wheelchairInfo.batteryPercentage || this.data.deviceStatus.batteryLevel
      });
    }
  },

  // 控制轮椅移动
  startMove: function(e) {
    if (!this.data.connected) return;

    const direction = e.currentTarget.dataset.direction;

    this.setData({
      currentDirection: direction,
      isMoving: true
    });

    // 发送移动命令
    this.sendMoveCommand(direction);

    // 设置持续发送命令的定时器
    const moveInterval = setInterval(() => {
      if (this.data.isMoving) {
        this.sendMoveCommand(direction);
      } else {
        clearInterval(moveInterval);
      }
    }, 200);

    this.setData({
      moveInterval: moveInterval
    });
  },

  // 停止移动
  stopMove: function() {
    if (!this.data.connected) return;

    // 清除移动定时器
    if (this.data.moveInterval) {
      clearInterval(this.data.moveInterval);
    }

    this.setData({
      currentDirection: '',
      isMoving: false,
      moveInterval: null
    });

    // 发送停止命令
    this.sendMoveCommand('stop');
  },

  // 紧急停止
  emergencyStop: function() {
    if (!this.data.connected) return;

    this.stopMove();

    wx.showToast({
      title: '紧急停止',
      icon: 'none'
    });
  },

  // 发送移动命令
  sendMoveCommand: function(direction) {
    // 在实际应用中，这里应该通过WebSocket或其他方式发送命令
    console.log('发送移动命令:', direction, '速度:', this.data.speed);

    // 模拟命令发送
    // 实际应用中应该实现真实的命令发送逻辑
  },

  // 修改速度
  changeSpeed: function(e) {
    const speed = parseFloat(e.detail.value).toFixed(1);
    this.setData({
      speed: parseFloat(speed)
    });
  },

  // 切换控制模式
  switchControlMode: function() {
    // 只需简单地切换模式，不需要校准检查
    const newMode = this.data.controlMode === "manual" ? "eyeTracking" : "manual";

    this.setData({
      controlMode: newMode === 'manual' ? 'manual' : 'eye'
    });

    console.log('当前控制模式:', this.data.controlMode, '摄像头状态:', this.data.cameraOn);

    wx.showToast({
      title: newMode === "manual" ? "已切换至手动控制" : "已切换至眼动控制",
      icon: 'none'
    });
  },

  // 显示眼动模式校准对话框
  showCalibrationDialog: function() {
    wx.showModal({
      title: '眼动模式校准',
      content: '首次使用眼动模式需要进行校准，确保摄像头能够准确捕捉您的眼球运动。是否现在开始校准？',
      confirmText: '开始校准',
      cancelText: '稍后再说',
      success: (res) => {
        if (res.confirm) {
          this.startCalibration();
        } else {
          // 用户取消校准，回到手动模式
          this.setData({
            controlMode: 'manual',
            eyeTrackingStatus: '未校准'
          });
        }
      }
    });
  },

  // 开始眼动模式校准
  startCalibration: function() {
    this.setData({
      showCalibrationModal: true
    });
  },

  // 完成眼动校准
  completeCalibration: function() {
    this.setData({
      showCalibrationModal: false,
      isEyeTrackingCalibrated: true
    });

    wx.showToast({
      title: '校准成功',
      icon: 'success'
    });
  },

  // 取消眼动校准
  cancelCalibration: function() {
    this.setData({
      showCalibrationModal: false
    });
  },

  // 激活眼动跟踪
  activateEyeTracking: function() {
    if (!this.data.connected || !this.data.cameraOn) return;

    this.setData({
      eyeTrackingStatus: '跟踪中'
    });

    // 模拟眼动跟踪指令发送
    this.eyeTrackingInterval = setInterval(() => {
      if (this.data.controlMode === 'eyetracking') {
        // 在实际应用中，这里应该是根据摄像头捕捉的眼球运动数据
        // 来决定发送什么样的移动指令
        const directions = ['forward', 'backward', 'left', 'right', 'stop'];
        const randomIndex = Math.floor(Math.random() * 5);

        console.log('眼动跟踪指令:', directions[randomIndex]);

        // 每10秒模拟一次方向变化，实际应用中会根据实时眼球跟踪数据决定
        if (Math.random() > 0.9) {
          const randomDirection = directions[Math.floor(Math.random() * 4)]; // 不包括stop
          wx.showToast({
            title: `检测到眼球指向${this.getDirectionText(randomDirection)}`,
            icon: 'none'
          });
        }
      } else {
        clearInterval(this.eyeTrackingInterval);
      }
    }, 1000);
  },

  // 获取方向文本
  getDirectionText: function(direction) {
    switch(direction) {
      case 'forward': return '前进';
      case 'backward': return '后退';
      case 'left': return '左转';
      case 'right': return '右转';
      case 'stop': return '停止';
      default: return '';
    }
  },

  // 重置眼动跟踪校准
  resetEyeTrackingCalibration: function() {
    if (this.data.controlMode === 'eyetracking') {
      // 先切换回手动模式
      this.setData({
        controlMode: 'manual'
      });
    }

    // 清除眼动跟踪定时器
    if (this.eyeTrackingInterval) {
      clearInterval(this.eyeTrackingInterval);
    }

    // 重置校准状态
    this.setData({
      isEyeTrackingCalibrated: false,
      eyeTrackingStatus: '未校准'
    });

    wx.showToast({
      title: '已重置眼动校准',
      icon: 'success'
    });
  },

  // 获取视频流URL
  getStreamUrl: function() {
    return new Promise((resolve, reject) => {
      // 这里应该是实际获取视频流的逻辑
      // 示例中使用模拟的视频流URL
      setTimeout(() => {
        // 模拟成功获取视频流
        if (Math.random() > 0.2) { // 80%的概率成功
          resolve('https://example.com/video-stream');
        } else {
          reject(new Error('获取视频流失败'));
        }
      }, 1000);
    });
  },

  // 切换摄像头
  toggleCamera: function() {
    if (!this.data.connected) return;

    const newCameraState = !this.data.cameraOn;

    // 如果关闭摄像头，但当前是眼动模式，提示先切换模式
    if (!newCameraState && this.data.controlMode === 'eyetracking') {
      wx.showModal({
        title: '提示',
        content: '眼动模式需要摄像头支持，关闭摄像头将自动切换到手动模式。',
        confirmText: '确定',
        success: (res) => {
          if (res.confirm) {
            this.setData({
              cameraOn: false,
              controlMode: 'manual'
            });

            // 清除眼动跟踪定时器
            if (this.eyeTrackingInterval) {
              clearInterval(this.eyeTrackingInterval);
            }
          }
        }
      });
      return;
    }

    this.setData({
      cameraOn: newCameraState
    });

    console.log('摄像头开关状态:', this.data.cameraOn, '连接状态:', this.data.connected);

    if (newCameraState) {
      // 请求相机权限
      wx.authorize({
        scope: 'scope.camera',
        success: () => {
          wx.showToast({
            title: '摄像头已开启',
            icon: 'success'
          });
        },
        fail: () => {
          wx.showToast({
            title: '未获得相机权限',
            icon: 'none'
          });
          this.setData({
            cameraOn: false
          });
        }
      });
    }
  },

  // 处理摄像头错误
  handleCameraError: function(e) {
    console.error('摄像头错误:', e);

    this.setData({
      cameraOn: false,
      videoUrl: ''
    });

    // 如果在眼动模式下摄像头出错，自动切换到手动模式
    if (this.data.controlMode === 'eyetracking') {
      this.setData({
        controlMode: 'manual'
      });

      // 清除眼动跟踪定时器
      if (this.eyeTrackingInterval) {
        clearInterval(this.eyeTrackingInterval);
      }
    }

    wx.showToast({
      title: '摄像头连接失败',
      icon: 'none'
    });
  },

  // 切换灯光
  toggleLight: function() {
    if (!this.data.connected) return;

    const newLightState = !this.data.lightOn;
    this.setData({
      lightOn: newLightState
    });

    // 发送灯光控制命令
    console.log('灯光状态:', newLightState ? '开启' : '关闭');

    wx.showToast({
      title: newLightState ? '灯光已开启' : '灯光已关闭',
      icon: 'none'
    });
  },

  // 按喇叭
  toggleHorn: function() {
    if (!this.data.connected) return;

    // 发送喇叭命令
    console.log('按喇叭');

    wx.showToast({
      title: '喇叭已触发',
      icon: 'none'
    });
  },

  // 激活停车锁定
  activateParkingMode: function() {
    if (!this.data.connected) return;

    wx.showModal({
      title: '停车锁定',
      content: '确定要启用停车锁定模式吗？这将锁定轮椅电机直到解锁。',
      success: (res) => {
        if (res.confirm) {
          // 发送停车锁定命令
          console.log('启用停车锁定');

          wx.showToast({
            title: '停车锁定已启用',
            icon: 'success'
          });
        }
      }
    });
  },

  // 跳转到返航规划页面
  goToRouteHome: function() {
    wx.navigateTo({
      url: '/pages/route/route'
    });
  },

  // 校准眼动控制
  calibrateEyeTracking: function() {
    wx.showLoading({
      title: '正在校准中...',
    });

    // 模拟校准过程
    setTimeout(() => {
      wx.hideLoading();
      this.setData({
        isEyeTrackingCalibrated: true,
        eyeTrackingActive: this.data.controlMode === 'eyetracking'
      });

      wx.showToast({
        title: '校准成功',
        icon: 'success'
      });
    }, 2000);
  },

  // 显示校准提示
  showCalibrationTip: function() {
    wx.showModal({
      title: '眼动追踪未校准',
      content: '使用眼动控制前需要进行眼动追踪校准，是否立即校准？',
      confirmText: '立即校准',
      cancelText: '稍后再说',
      success: (res) => {
        if (res.confirm) {
          this.calibrateEyeTracking();
        }
      }
    });
  },

  // 调整速度
  adjustSpeed: function(e) {
    const speed = parseFloat(e.detail.value).toFixed(1);
    this.setData({
      speed: parseFloat(speed)
    });
  },

  // 控制方向
  controlDirection: function(e) {
    if (!this.data.connected) {
      wx.showToast({
        title: '请先连接设备',
        icon: 'none'
      });
      return;
    }

    // 获取点击的按钮数据
    const direction = e.currentTarget.dataset.direction;

    // 在实际应用中，这里应该发送指令到轮椅设备
    wx.showToast({
      title: '正在移动: ' + direction,
      icon: 'none'
    });
  },

  // 返回首页
  goToHome: function() {
    wx.navigateBack({
      delta: 1
    });
  },

  // 设置
  goToSettings: function() {
    wx.navigateTo({
      url: '../settings/settings',
    });
  }
})
