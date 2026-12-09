// pages/health-check/health-check.js
const app = getApp();

// 模拟健康历史数据
const mockHealthData = {
  heartRate: Array(24).fill(0).map(() => Math.floor(65 + Math.random() * 35)),
  oxygen: Array(24).fill(0).map(() => Math.floor(93 + Math.random() * 7)),
  temperature: Array(24).fill(0).map(() => (36 + Math.random()).toFixed(1))
};

// 时间标签（最近24小时，每小时一个点）
const timeLabels = Array(24).fill(0).map((_, i) => {
  const now = new Date();
  now.setHours(now.getHours() - 23 + i);
  return `${now.getHours()}:00`;
});

Page({

  /**
   * 页面的初始数据
   */
  data: {
    heartRate: 75,
    heartRateStatus: 'normal',
    heartRateStatusText: '正常',

    oxygenLevel: 98,
    oxygenStatus: 'normal',
    oxygenStatusText: '正常',

    bodyTemp: 36.5,
    tempStatus: 'normal',
    tempStatusText: '正常',

    lastUpdate: '刚刚',
    isMonitoring: false,

    monitorTimer: null,

    emergencyContact: {
      name: '张医生',
      relation: '主治医师',
      phone: ''
    },

    // 图表相关数据
    activeChart: 'heartRate',
    chartTimeRange: '最近24小时',
    healthHistory: {
      heartRate: [],
      oxygen: [],
      temperature: []
    }
  },

  /**
   * 生命周期函数--监听页面加载
   */
  onLoad: function (options) {
    this.updateHealthData();
    this.initHealthHistory();
  },

  /**
   * 生命周期函数--监听页面初次渲染完成
   */
  onReady() {
    // 初始化绘制图表
    this.drawChart('heartRateChart', this.data.healthHistory.heartRate, '#FF9500', 60, 120);
  },

  /**
   * 生命周期函数--监听页面显示
   */
  onShow() {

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
    // 清除定时器
    if (this.data.monitorTimer) {
      clearInterval(this.data.monitorTimer);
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

  // 更新健康数据
  updateHealthData: function() {
    // 实际应用中应从传感器或后端API获取数据
    // 这里使用模拟数据

    // 模拟数据波动
    const heartRate = Math.floor(70 + Math.random() * 20); // 70-90之间
    const oxygenLevel = Math.floor(95 + Math.random() * 5); // 95-100之间
    const bodyTemp = (36 + Math.random()).toFixed(1); // 36-37之间

    // 心率状态判断
    let heartRateStatus = 'normal';
    let heartRateStatusText = '正常';

    if (heartRate > 100) {
      heartRateStatus = 'alert';
      heartRateStatusText = '偏高';
    } else if (heartRate > 90) {
      heartRateStatus = 'warning';
      heartRateStatusText = '略高';
    } else if (heartRate < 60) {
      heartRateStatus = 'alert';
      heartRateStatusText = '偏低';
    } else if (heartRate < 65) {
      heartRateStatus = 'warning';
      heartRateStatusText = '略低';
    }

    // 血氧状态判断
    let oxygenStatus = 'normal';
    let oxygenStatusText = '正常';

    if (oxygenLevel < 90) {
      oxygenStatus = 'alert';
      oxygenStatusText = '过低';
    } else if (oxygenLevel < 95) {
      oxygenStatus = 'warning';
      oxygenStatusText = '偏低';
    }

    // 体温状态判断
    let tempStatus = 'normal';
    let tempStatusText = '正常';

    if (bodyTemp > 37.5) {
      tempStatus = 'alert';
      tempStatusText = '发热';
    } else if (bodyTemp > 37.2) {
      tempStatus = 'warning';
      tempStatusText = '微热';
    } else if (bodyTemp < 36) {
      tempStatus = 'warning';
      tempStatusText = '偏低';
    }

    // 更新当前时间
    const now = new Date();
    const timeString = now.toLocaleTimeString('zh-CN', {hour: '2-digit', minute:'2-digit'});

    this.setData({
      heartRate,
      heartRateStatus,
      heartRateStatusText,
      oxygenLevel,
      oxygenStatus,
      oxygenStatusText,
      bodyTemp,
      tempStatus,
      tempStatusText,
      lastUpdate: timeString
    });

    // 检查异常情况并通知
    this.checkHealthAlerts({
      heartRate,
      oxygenLevel,
      bodyTemp
    });

    // 更新图表数据
    if (this.data.isMonitoring) {
      this.updateHealthHistory(heartRate, oxygenLevel, bodyTemp);
    }
  },

  // 检查健康警报
  checkHealthAlerts: function(healthData) {
    // 设置报警阈值
    const alerts = [];

    if (healthData.heartRate > 100 || healthData.heartRate < 60) {
      alerts.push(`心率异常 (${healthData.heartRate}bpm)`);
    }

    if (healthData.oxygenLevel < 90) {
      alerts.push(`血氧偏低 (${healthData.oxygenLevel}%)`);
    }

    if (healthData.bodyTemp > 37.5) {
      alerts.push(`体温偏高 (${healthData.bodyTemp}°C)`);
    }

    // 如果有警报，显示提示
    if (alerts.length > 0 && this.data.isMonitoring) {
      wx.showModal({
        title: '健康异常提醒',
        content: alerts.join('\n'),
        confirmText: '联系医生',
        cancelText: '我知道了',
        success: (res) => {
          if (res.confirm) {
            this.callEmergencyContact();
          }
        }
      });
    }
  },

  // 切换监测状态
  toggleMonitoring: function() {
    const isMonitoring = !this.data.isMonitoring;

    if (isMonitoring) {
      // 开始监测，设置定时更新
      const monitorTimer = setInterval(() => {
        this.updateHealthData();
      }, 5000); // 每5秒更新一次数据

      this.setData({
        isMonitoring: true,
        monitorTimer: monitorTimer
      });

      wx.showToast({
        title: '开始健康监测',
        icon: 'success'
      });
    } else {
      // 停止监测，清除定时器
      clearInterval(this.data.monitorTimer);

      this.setData({
        isMonitoring: false,
        monitorTimer: null
      });

      wx.showToast({
        title: '已停止监测',
        icon: 'none'
      });
    }
  },

  // 呼叫紧急联系人
  callEmergencyContact: function() {
    wx.showModal({
      title: '紧急呼叫',
      content: `确定要拨打${this.data.emergencyContact.name}的电话吗？`,
      success: (res) => {
        if (res.confirm) {
          wx.makePhoneCall({
            phoneNumber: this.data.emergencyContact.phone,
            success: () => {
              console.log('拨打电话成功');
            },
            fail: (err) => {
              console.error('拨打电话失败', err);
              wx.showToast({
                title: '拨打失败，请手动拨打',
                icon: 'none'
              });
            }
          });
        }
      }
    });
  },

  // 初始化健康历史数据
  initHealthHistory: function() {
    // 实际中应该从存储或API获取
    // 使用模拟数据
    this.setData({
      'healthHistory.heartRate': mockHealthData.heartRate,
      'healthHistory.oxygen': mockHealthData.oxygen,
      'healthHistory.temperature': mockHealthData.temperature
    });
  },

  // 更新健康历史数据
  updateHealthHistory: function(heartRate, oxygenLevel, bodyTemp) {
    // 移除最旧的数据点，添加新的数据点
    const heartRateHistory = [...this.data.healthHistory.heartRate];
    const oxygenHistory = [...this.data.healthHistory.oxygen];
    const tempHistory = [...this.data.healthHistory.temperature];

    heartRateHistory.shift();
    heartRateHistory.push(heartRate);

    oxygenHistory.shift();
    oxygenHistory.push(oxygenLevel);

    tempHistory.shift();
    tempHistory.push(bodyTemp);

    this.setData({
      'healthHistory.heartRate': heartRateHistory,
      'healthHistory.oxygen': oxygenHistory,
      'healthHistory.temperature': tempHistory
    });

    // 如果当前正在查看对应的图表，则更新
    if (this.data.activeChart === 'heartRate') {
      this.drawChart('heartRateChart', heartRateHistory, '#FF9500', 60, 120);
    } else if (this.data.activeChart === 'oxygen') {
      this.drawChart('oxygenChart', oxygenHistory, '#34C759', 90, 100);
    } else if (this.data.activeChart === 'temperature') {
      this.drawChart('temperatureChart', tempHistory, '#FF3B30', 35.5, 38);
    }
  },

  // 切换图表类型
  switchChart: function(e) {
    const type = e.currentTarget.dataset.type;

    if (type === this.data.activeChart) {
      return; // 已经是当前选中的图表
    }

    this.setData({
      activeChart: type
    });

    // 根据类型绘制对应图表
    if (type === 'heartRate') {
      this.drawChart('heartRateChart', this.data.healthHistory.heartRate, '#FF9500', 60, 120);
    } else if (type === 'oxygen') {
      this.drawChart('oxygenChart', this.data.healthHistory.oxygen, '#34C759', 90, 100);
    } else if (type === 'temperature') {
      this.drawChart('temperatureChart', this.data.healthHistory.temperature, '#FF3B30', 35.5, 38);
    }
  },

  // 绘制图表
  drawChart: function(canvasId, dataPoints, lineColor, minValue, maxValue) {
    // 使用Canvas 2D接口
    const query = wx.createSelectorQuery().in(this);
    query.select(`#${canvasId}`)
      .fields({ node: true, size: true })
      .exec((res) => {
        const canvas = res[0].node;
        const ctx = canvas.getContext('2d');

        const canvasWidth = res[0].width;
        const canvasHeight = res[0].height;

        // 设置canvas的宽高（解决高清屏模糊问题）
        const dpr = wx.getSystemInfoSync().pixelRatio;
        canvas.width = canvasWidth * dpr;
        canvas.height = canvasHeight * dpr;
        ctx.scale(dpr, dpr);

        const padding = 30;
        const chartWidth = canvasWidth - padding * 2;
        const chartHeight = canvasHeight - padding * 2;

        // 清除画布
        ctx.clearRect(0, 0, canvasWidth, canvasHeight);

        // 绘制背景网格
        ctx.beginPath();
        ctx.strokeStyle = '#f0f0f0';
        ctx.lineWidth = 1;

        // 横向网格线
        for (let i = 0; i <= 4; i++) {
          const y = padding + (chartHeight / 4) * i;
          ctx.moveTo(padding, y);
          ctx.lineTo(padding + chartWidth, y);
        }

        // 纵向网格线
        for (let i = 0; i <= 6; i++) {
          const x = padding + (chartWidth / 6) * i;
          ctx.moveTo(x, padding);
          ctx.lineTo(x, padding + chartHeight);
        }

        ctx.stroke();

        // 绘制数据曲线
        if (dataPoints.length > 0) {
          ctx.beginPath();
          ctx.strokeStyle = lineColor;
          ctx.lineWidth = 2;

          const range = maxValue - minValue;

          dataPoints.forEach((value, index) => {
            const x = padding + (chartWidth / (dataPoints.length - 1)) * index;
            const normalizedValue = (value - minValue) / range; // 值归一化到0-1
            const y = padding + chartHeight - (normalizedValue * chartHeight);

            if (index === 0) {
              ctx.moveTo(x, y);
            } else {
              ctx.lineTo(x, y);
            }
          });

          ctx.stroke();

          // 绘制数据点
          dataPoints.forEach((value, index) => {
            const x = padding + (chartWidth / (dataPoints.length - 1)) * index;
            const normalizedValue = (value - minValue) / range;
            const y = padding + chartHeight - (normalizedValue * chartHeight);

            ctx.beginPath();
            ctx.fillStyle = '#fff';
            ctx.strokeStyle = lineColor;
            ctx.lineWidth = 2;
            ctx.arc(x, y, 3, 0, Math.PI * 2);
            ctx.fill();
            ctx.stroke();
          });

          // 绘制起始点和结束点的数值
          ctx.font = '12px sans-serif';
          ctx.fillStyle = '#333';

          // 起始值
          ctx.fillText(dataPoints[0], padding, padding - 10);

          // 结束值
          const lastIndex = dataPoints.length - 1;
          const lastX = padding + (chartWidth / (dataPoints.length - 1)) * lastIndex;
          ctx.fillText(dataPoints[lastIndex], lastX - 10, padding - 10);

          // 最大值和最小值
          const maxVal = Math.max(...dataPoints);
          const minVal = Math.min(...dataPoints);
          const maxIndex = dataPoints.indexOf(maxVal);
          const minIndex = dataPoints.indexOf(minVal);

          const maxX = padding + (chartWidth / (dataPoints.length - 1)) * maxIndex;
          const maxNormalizedValue = (maxVal - minValue) / range;
          const maxY = padding + chartHeight - (maxNormalizedValue * chartHeight);

          const minX = padding + (chartWidth / (dataPoints.length - 1)) * minIndex;
          const minNormalizedValue = (minVal - minValue) / range;
          const minY = padding + chartHeight - (minNormalizedValue * chartHeight);

          ctx.fillText(maxVal, maxX - 10, maxY - 10);
          ctx.fillText(minVal, minX - 10, minY + 15);
        }
      });
  }
})
