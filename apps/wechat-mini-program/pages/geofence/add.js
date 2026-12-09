const previewMap = require('../../utils/mapService');
// pages/geofence/add.js
const fenceStore = require('../../utils/fenceStore');
Page({

  /**
   * 页面的初始数据
   */
  data: {
    // 地图相关
    latitude: 26.571231,
    longitude: 106.671631,
    scale: 16,
    markers: [{
      id: 1,
      latitude: 26.571231,
      longitude: 106.671631,
      width: 32,
      height: 32,
      callout: {
        content: '当前位置',
        color: '#333333',
        fontSize: 12,
        borderRadius: 5,
        padding: 8,
        display: 'ALWAYS',
        bgColor: '#ffffff'
      }
    }],
    circles: [{
      latitude: 26.571231,
      longitude: 106.671631,
      color: '#1976D250',
      fillColor: '#1976D220',
      radius: 200,
      strokeWidth: 2
    }],
    polygons: [], // 初始化为空数组
    mapCtx: null,

    // 围栏参数
    fenceName: "",
    fenceType: "circle", // 默认为圆形
    radius: 200, // 默认200米

    // 通知选项
    exitNotification: true,
    contactNotification: false,
    soundAlert: true,

    // 页面状态
    isCreatingPolygon: false,
    isCreatingCustom: false,
    polygonPoints: [],
    customPoints: [],

    // 用户当前位置
    userLocation: {
      latitude: 26.571231,
      longitude: 106.671631
    },

    // 是否可以保存
    canSave: true
  },

  /**
   * 生命周期函数--监听页面加载
   */
  onLoad(options) {
    const fence = options.id && fenceStore.get(options.id);
    if (!fence) { this.getCurrentLocation(); return; }
    this.editingFence = fence;
    const center = fence.center || fence.points[0];
    this.selectFenceType(fence.type);
    const fields = {
      fenceName: fence.name, latitude: center.latitude, longitude: center.longitude,
      exitNotification: fence.exitNotification, contactNotification: fence.contactNotification,
      soundAlert: fence.soundAlert, radius: fence.radius || 200
    };
    if (fence.type === 'circle') {
      fields['markers[0].latitude'] = center.latitude;
      fields['markers[0].longitude'] = center.longitude;
      fields['circles[0].latitude'] = center.latitude;
      fields['circles[0].longitude'] = center.longitude;
      fields['circles[0].radius'] = fence.radius;
    } else {
      fields[fence.type === 'polygon' ? 'polygonPoints' : 'customPoints'] = fence.points;
      fields['polygons[0].points'] = fence.points;
    }
    this.setData(fields);
  },

  /**
   * 生命周期函数--监听页面初次渲染完成
   */
  onReady() {
    // 获取地图上下文
    this.setData({
      mapCtx: wx.createMapContext('fenceMap')
    });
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

  // 获取当前位置并设置为围栏中心
  getCurrentLocation: function () {
    previewMap.getCurrentLocation({
      type: 'gcj02',
      success: (res) => {
        const { latitude, longitude } = res;
        // 更新地图中心点
        this.setData({
          latitude,
          longitude,
          'markers[0].latitude': latitude,
          'markers[0].longitude': longitude,
          'circles[0].latitude': latitude,
          'circles[0].longitude': longitude,
          userLocation: {
            latitude,
            longitude
          }
        });
      },
      fail: (err) => {
        console.error('获取位置失败', err);
        // 使用默认位置（贵州师范学院）
        this.setData({
          latitude: 26.571231,
          longitude: 106.671631,
          'markers[0].latitude': 26.571231,
          'markers[0].longitude': 106.671631,
          'circles[0].latitude': 26.571231,
          'circles[0].longitude': 106.671631,
          userLocation: {
            latitude: 26.571231,
            longitude: 106.671631
          }
        });
        wx.showToast({
          title: '获取位置失败，使用默认位置',
          icon: 'none'
        });
      }
    });
  },

  // 地图控制 - 放大
  zoomIn: function () {
    let scale = this.data.scale;
    if (scale < 20) {
      this.setData({
        scale: scale + 1
      });
    }
  },

  // 地图控制 - 缩小
  zoomOut: function () {
    let scale = this.data.scale;
    if (scale > 5) {
      this.setData({
        scale: scale - 1
      });
    }
  },

  // 地图控制 - 移动到当前位置
  moveToCurrentLocation: function () {
    if (!this.data.mapCtx) {
      this.setData({
        mapCtx: wx.createMapContext('fenceMap')
      });
    }
    this.data.mapCtx.moveToLocation();
    // 更新当前位置
    this.getCurrentLocation();
  },

  // 地图区域改变事件
  onMapRegionChange: function (e) {
    // 只有当地图停止拖动时才更新位置
    if (e.type === 'end' && e.causedBy === 'drag') {
      if (!this.data.mapCtx) {
        this.setData({
          mapCtx: wx.createMapContext('fenceMap')
        });
      }

      this.data.mapCtx.getCenterLocation({
        success: (res) => {
          // 更新中心点和圆形围栏的位置
          if (this.data.fenceType === 'circle') {
            this.setData({
              'markers[0].latitude': res.latitude,
              'markers[0].longitude': res.longitude,
              'circles[0].latitude': res.latitude,
              'circles[0].longitude': res.longitude
            });
          }
        }
      });
    }
  },

  // 围栏名称输入
  onFenceNameInput: function (e) {
    this.setData({
      fenceName: e.detail.value,
      canSave: e.detail.value.trim() !== ''
    });
  },

  // 围栏类型切换
  toggleFenceType: function (e) {
    let nextType = '';
    switch (this.data.fenceType) {
      case 'circle':
        nextType = 'polygon';
        break;
      case 'polygon':
        nextType = 'custom';
        break;
      case 'custom':
        nextType = 'circle';
        break;
      default:
        nextType = 'circle';
    }

    this.selectFenceType(nextType);
  },

  // 选择围栏类型
  selectFenceType: function (type) {
    const fenceType = typeof type === 'string' ? type : type.currentTarget.dataset.type;

    // 重置多边形数据，避免t.map错误
    const polygons = [];

    // 如果选择了多边形或自定义围栏，创建一个带有空点数组的多边形
    if (fenceType === 'polygon' || fenceType === 'custom') {
      polygons.push({
        points: [],
        strokeWidth: 2,
        strokeColor: fenceType === 'polygon' ? '#1976D2' : '#FF4081',
        fillColor: fenceType === 'polygon' ? '#1976D220' : '#FF408120'
      });
    }

    // 重置所有创建状态
    this.setData({
      fenceType,
      isCreatingPolygon: fenceType === 'polygon',
      isCreatingCustom: fenceType === 'custom',
      polygonPoints: [],
      customPoints: [],
      polygons
    });

    if (fenceType === 'polygon' || fenceType === 'custom') {
      wx.showToast({
        title: fenceType === 'polygon' ? '请在地图上点击绘制多边形' : '请在地图上自由框选区域',
        icon: 'none',
        duration: 2000
      });
    }
  },

  // 选择圆形围栏
  selectCircleFence: function() {
    this.selectFenceType('circle');
  },

  // 选择多边形围栏
  selectPolygonFence: function() {
    this.selectFenceType('polygon');
  },

  // 选择自定义围栏
  selectCustomFence: function() {
    this.selectFenceType('custom');
  },

  // 调整围栏半径
  onRadiusInput: function (e) {
    const radius = parseInt(e.detail.value) || 200;
    this.setData({
      radius: radius,
      'circles[0].radius': radius
    });
  },

  // 调整围栏半径的滑块功能
  adjustRadius: function (e) {
    const radius = parseInt(e.detail.value) || 200;
    this.setData({
      radius: radius,
      'circles[0].radius': radius
    });
  },

  // 切换通知选项
  toggleExitNotification: function () {
    this.setData({
      exitNotification: !this.data.exitNotification
    });
  },

  toggleContactNotification: function () {
    this.setData({
      contactNotification: !this.data.contactNotification
    });
  },

  toggleSoundAlert: function () {
    this.setData({
      soundAlert: !this.data.soundAlert
    });
  },

  // 重置围栏
  resetFence: function () {
    if (this.data.fenceType === 'circle') {
      // 重置为当前位置
      this.getCurrentLocation();
    } else {
      // 重置多边形或自定义围栏，确保polygons是有效的数组结构
      const polygons = [{
        points: [],
        strokeWidth: 2,
        strokeColor: this.data.fenceType === 'polygon' ? '#1976D2' : '#FF4081',
        fillColor: this.data.fenceType === 'polygon' ? '#1976D220' : '#FF408120'
      }];

      this.setData({
        polygonPoints: [],
        customPoints: [],
        polygons
      });
    }
  },

  // 地图点击事件，用于创建多边形或自定义围栏
  onMapTap: function (e) {
    const { latitude, longitude } = e.detail;

    if (this.data.isCreatingPolygon) {
      let newPoints = [...this.data.polygonPoints];

      newPoints.push({
        latitude,
        longitude
      });

      // 确保创建有效的多边形结构
      const polygons = [{
        points: newPoints,
        strokeWidth: 2,
        strokeColor: '#1976D2',
        fillColor: '#1976D220'
      }];

      this.setData({
        polygonPoints: newPoints,
        polygons
      });
    } else if (this.data.isCreatingCustom) {
      let newPoints = [...this.data.customPoints];

      newPoints.push({
        latitude,
        longitude
      });

      // 确保创建有效的多边形结构
      const polygons = [{
        points: newPoints,
        strokeWidth: 2,
        strokeColor: '#FF4081',
        fillColor: '#FF408120'
      }];

      this.setData({
        customPoints: newPoints,
        polygons
      });
    }
  },

  // 保存围栏
  onSave: function () {
    // 验证名称
    if (!this.data.fenceName) {
      wx.showToast({
        title: '请输入围栏名称',
        icon: 'none'
      });
      return;
    }

    // 验证围栏类型和数据
    if (this.data.fenceType === 'polygon' && this.data.polygonPoints.length < 3) {
      wx.showToast({
        title: '多边形围栏至少需要3个点',
        icon: 'none'
      });
      return;
    }

    if (this.data.fenceType === 'custom' && this.data.customPoints.length < 3) {
      wx.showToast({
        title: '自定义围栏至少需要3个点',
        icon: 'none'
      });
      return;
    }

    // 准备围栏数据
    let fenceData = {
      name: this.data.fenceName,
      exitNotification: this.data.exitNotification,
      contactNotification: this.data.contactNotification,
      soundAlert: this.data.soundAlert,
      active: true,
      createdAt: new Date().toISOString()
    };

    // 根据围栏类型添加特定数据
    if (this.data.fenceType === 'circle') {
      fenceData = {
        ...fenceData,
        type: 'circle',
        latitude: this.data.markers[0].latitude,
        longitude: this.data.markers[0].longitude,
        radius: this.data.radius,
        color: '#1976D2'
      };
    } else if (this.data.fenceType === 'polygon') {
      fenceData = {
        ...fenceData,
        type: 'polygon',
        points: this.data.polygonPoints,
        color: '#1976D2'
      };
    } else if (this.data.fenceType === 'custom') {
      fenceData = {
        ...fenceData,
        type: 'custom',
        points: this.data.customPoints,
        color: '#FF4081'
      };
    }

    const existing = this.editingFence;
    fenceData.id = existing ? existing.id : Date.now().toString(36);
    fenceData.enabled = existing ? existing.enabled : true;
    if (fenceData.type === 'circle') {
      fenceData.center = { latitude: fenceData.latitude, longitude: fenceData.longitude };
    }
    fenceStore.save(fenceData);

    // 显示保存成功提示
    wx.showToast({
      title: '保存成功',
      icon: 'success',
      duration: 2000,
      success: () => {
        // 延迟返回到列表页面
        setTimeout(() => {
          wx.navigateBack({
            delta: 1
          });
        }, 1500);
      }
    });
  },

  // 取消添加围栏
  onCancel: function () {
    wx.navigateBack();
  }
});
