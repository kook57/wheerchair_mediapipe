const previewMap = require('../../utils/mapService');
// pages/geofence/geofence.js
const fenceStore = require('../../utils/fenceStore');

Page({

  /**
   * 页面的初始数据
   */
  data: {
    latitude: 26.575200,  // 默认贵州师范学院的坐标
    longitude: 106.722700,
    scale: 16,
    markers: [],
    circles: [],
    polygons: [],
    showLocation: true,
    fences: [],
    settings: {
      notifyOnFenceEvent: true,
      soundAlert: true,
      notifyContacts: false
    }
  },

  /**
   * 生命周期函数--监听页面加载
   */
  onLoad: function(options) {
    this.getCurrentLocation();
    const saved = wx.getStorageSync('previewFenceSettings');
    if (saved) this.setData({ settings: saved });
    this.loadFences();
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
    this.loadFences();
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

  /**
   * 获取当前位置
   */
  getCurrentLocation: function() {
    previewMap.getCurrentLocation({
      type: 'gcj02',
      success: (res) => {
        this.setData({
          latitude: res.latitude,
          longitude: res.longitude,
          markers: [{
            id: 0,
            latitude: res.latitude,
            longitude: res.longitude,
            width: 32,
            height: 32,
            iconPath: '/images/wheelchair-marker.png',
            title: '当前位置'
          }]
        });

        // 检查是否在围栏内
        this.checkFenceStatus(res.latitude, res.longitude);
      },
      fail: () => {
        wx.showToast({
          title: '获取位置失败',
          icon: 'none'
        });
      }
    });
  },

  /**
   * 加载围栏数据
   */
  loadFences: function() {
    this.setData({ fences: fenceStore.list() });

    // 更新地图上的围栏显示
    this.updateFenceDisplay();
  },

  /**
   * 更新地图上的围栏显示
   */
  updateFenceDisplay: function() {
    const circles = [];
    const polygons = [];

    this.data.fences.forEach(fence => {
      if (!fence.enabled) return;

      if (fence.type === 'circle') {
        circles.push({
          latitude: fence.center.latitude,
          longitude: fence.center.longitude,
          radius: fence.radius,
          color: fence.color + '33',  // 33表示20%透明度
          strokeWidth: 2,
          strokeColor: fence.color
        });
      } else if (fence.type === 'polygon' || fence.type === 'custom') {
        // 多边形围栏处理
        polygons.push({
          points: fence.points,
          strokeWidth: 2,
          strokeColor: fence.color,
          fillColor: fence.color + '33'
        });
      }
    });

    this.setData({
      circles: circles,
      polygons: polygons
    });
  },

  /**
   * 检查是否在围栏内
   */
  checkFenceStatus: function(latitude, longitude) {
    let isInside = false;

    // 检查每个围栏
    this.data.fences.forEach(fence => {
      if (!fence.enabled) return;

      if (fence.type === 'circle') {
        // 使用勾股定理计算距离
        const distance = this.calculateDistance(
          latitude, longitude,
          fence.center.latitude, fence.center.longitude
        );

        if (distance <= fence.radius) {
          isInside = true;
        }
      } else if (fence.type === 'polygon') {
        // 多边形围栏检查算法（PIP点包含算法）
        // 这里简化处理，实际应该使用专业的GeoJSON库
      }
    });

    // 不再显示任何警告弹窗
  },

  /**
   * 计算两点之间的距离（米）
   */
  calculateDistance: function(lat1, lon1, lat2, lon2) {
    const R = 6371000; // 地球半径，单位米
    const dLat = this.deg2rad(lat2 - lat1);
    const dLon = this.deg2rad(lon2 - lon1);
    const a =
      Math.sin(dLat/2) * Math.sin(dLat/2) +
      Math.cos(this.deg2rad(lat1)) * Math.cos(this.deg2rad(lat2)) *
      Math.sin(dLon/2) * Math.sin(dLon/2);
    const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1-a));
    const distance = R * c;
    return distance;
  },

  /**
   * 角度转弧度
   */
  deg2rad: function(deg) {
    return deg * (Math.PI/180);
  },

  /**
   * 地图缩放
   */
  zoomIn: function() {
    let scale = this.data.scale;
    if (scale < 20) {
      scale++;
      this.setData({ scale: scale });
    }
  },

  /**
   * 地图缩小
   */
  zoomOut: function() {
    let scale = this.data.scale;
    if (scale > 3) {
      scale--;
      this.setData({ scale: scale });
    }
  },

  /**
   * 移动到当前位置
   */
  moveToLocation: function() {
    this.getCurrentLocation();
  },

  /**
   * 地图区域改变事件
   */
  onMapRegionChange: function(e) {
    // 可以根据需要在这里处理地图区域变化事件
  },

  /**
   * 地图点击事件
   */
  onMapTap: function(e) {
    // 可以在这里处理地图点击事件，如选定位置创建新围栏等
  },

  /**
   * 跳转到添加围栏页面
   */
  navigateToAddFence: function() {
    wx.navigateTo({
      url: '/pages/geofence/add',
    });
  },

  /**
   * 显示围栏详情
   */
  showFenceDetail: function(e) {
    const fenceId = e.currentTarget.dataset.fenceId;
    wx.navigateTo({
      url: `/pages/geofence/detail?id=${fenceId}`,
    });
  },

  /**
   * 切换围栏启用状态
   */
  toggleFence: function(e) {
    const fenceId = e.currentTarget.dataset.fenceId;
    const enabled = e.detail.value;

    const fence = fenceStore.get(fenceId);
    if (!fence) return;
    fenceStore.save({ ...fence, enabled });
    this.loadFences();
  },

  /**
   * 显示删除确认
   */
  showDeleteConfirm: function(e) {
    const fenceId = e.currentTarget.dataset.fenceId;
    const fence = fenceStore.get(fenceId);

    if (!fence) return;

    wx.showModal({
      title: '删除围栏',
      content: `确定要删除"${fence.name}"围栏吗？`,
      confirmText: '删除',
      confirmColor: '#FF3B30',
      success: (res) => {
        if (res.confirm) {
          this.deleteFence(fenceId);
        }
      }
    });
  },

  /**
   * 删除围栏
   */
  deleteFence: function(fenceId) {
    fenceStore.remove(fenceId);
    this.loadFences();
    wx.showToast({ title: '围栏已删除' });
  },

  /**
   * 切换设置
   */
  toggleSetting: function(e) {
    const setting = e.currentTarget.dataset.setting;
    const value = e.detail.value;

    this.setData({
      [`settings.${setting}`]: value
    });

    wx.setStorageSync('previewFenceSettings', this.data.settings);
  }
})
