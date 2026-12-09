const fenceStore = require('../../utils/fenceStore');
const mapService = require('../../utils/mapService');
const { phoneLocation } = require('../../runtime.config');

Page({
  data: {
    fence: null,
    phoneLocation,
    hasPosition: false,
    mapScale: 15,
    markers: [],
    circles: [],
    polygons: [],
    currentLocation: {
      latitude: 26.571231,
      longitude: 106.671631,
      address: '正在获取位置'
    },
    isInside: false,
    distance: 0
  },

  onLoad: function(options) {
    if (options.id) {
      this.fenceId = options.id;
    }
  },

  onShow: function() {
    if (this.fenceId) this.loadFenceDetail(this.fenceId);
    this.startLocationUpdates();
  },

  onHide() {
    if (this.locationTimer) {
      clearInterval(this.locationTimer);
      this.locationTimer = null;
    }
  },

  onUnload() {
    this.onHide();
  },

  loadFenceDetail: function(fenceId) {
    const saved = fenceStore.get(fenceId);
    if (!saved) return;
    const fence = {
      ...saved, type: saved.type === 'circle' ? '圆形' : '多边形',
      address: '本地围栏', active: saved.enabled, notification: saved.exitNotification
    };
    this.setData({ fence }, () => {
      this.refreshMapDisplay();
      this.checkFenceStatus();
    });
  },

  startLocationUpdates: function() {
    if (phoneLocation && !this.locationTimer) {
      this.locationTimer = setInterval(() => this.getCurrentLocation(), 5000);
    }
    this.getCurrentLocation();
  },

  getCurrentLocation: function() {
    mapService.getCurrentLocation({
      success: ({ latitude, longitude }) => {
        const address = phoneLocation ? latitude.toFixed(5) + ', ' + longitude.toFixed(5) : '演示位置';
        this.setData({ hasPosition: true, currentLocation: { latitude, longitude, address } }, () => {
          this.refreshMapDisplay();
          this.checkFenceStatus();
        });
      },
      fail: () => this.setData({ hasPosition: false, 'currentLocation.address': '未取得手机位置' }, () => {
        this.refreshMapDisplay();
      })
    });
  },

  refreshMapDisplay: function() {
    if (!this.data.fence) return;

    const fence = this.data.fence;
    let markers = [];
    let circles = [];
    let polygons = [];

    // 当前位置标记
    if (this.data.hasPosition) markers.push({
      id: 0,
      latitude: this.data.currentLocation.latitude,
      longitude: this.data.currentLocation.longitude,
      width: 30,
      height: 30,
      callout: {
        content: '当前位置',
        color: '#ffffff',
        fontSize: 12,
        borderRadius: 4,
        bgColor: '#4080ff',
        padding: 5,
        display: 'ALWAYS'
      }
    });

    // 根据围栏类型添加相应的图形
    if (fence.type === '圆形') {
      // 圆形围栏中心标记
      markers.push({
        id: 1,
        latitude: fence.latitude,
        longitude: fence.longitude,
        width: 30,
        height: 30,
        callout: {
          content: fence.name,
          color: '#ffffff',
          fontSize: 12,
          borderRadius: 4,
          bgColor: '#ff4081',
          padding: 5,
          display: 'ALWAYS'
        }
      });

      // 圆形围栏
      circles.push({
        latitude: fence.latitude,
        longitude: fence.longitude,
        radius: fence.radius,
        color: '#ff408133',
        strokeWidth: 2,
        strokeColor: '#ff4081'
      });
    } else if (fence.type === '多边形') {
      // 多边形围栏的每个顶点标记
      fence.points.forEach((point, index) => {
        markers.push({
          id: index + 1,
          latitude: point.latitude,
          longitude: point.longitude,
          width: 20,
          height: 20
        });
      });

      // 多边形围栏
      polygons.push({
        points: fence.points,
        strokeWidth: 2,
        strokeColor: '#ff4081',
        fillColor: '#ff408133'
      });
    }

    this.setData({
      markers: markers,
      circles: circles,
      polygons: polygons
    });
  },

  checkFenceStatus: function() {
    if (!this.data.hasPosition) return;
    if (!this.data.fence || !this.data.currentLocation) return;

    const fence = this.data.fence;
    const currentLocation = this.data.currentLocation;
    let isInside = false;
    let distance = 0;

    if (fence.type === '圆形') {
      // 计算当前位置到围栏中心的距离
      distance = this.calculateDistance(
        currentLocation.latitude,
        currentLocation.longitude,
        fence.latitude,
        fence.longitude
      );

      // 判断是否在围栏内
      isInside = distance <= fence.radius;
    } else if (fence.type === '多边形') {
      // 判断点是否在多边形内
      isInside = this.isPointInPolygon(
        currentLocation.latitude,
        currentLocation.longitude,
        fence.points
      );

      // 计算到多边形边界的最短距离（简化版）
      // 实际应用中可能需要更复杂的算法
      let minDistance = Number.MAX_VALUE;
      for (let i = 0; i < fence.points.length; i++) {
        const p1 = fence.points[i];
        const p2 = fence.points[(i + 1) % fence.points.length];

        const d = this.calculateDistanceToLine(
          currentLocation.latitude,
          currentLocation.longitude,
          p1.latitude,
          p1.longitude,
          p2.latitude,
          p2.longitude
        );

        if (d < minDistance) {
          minDistance = d;
        }
      }

      distance = isInside ? 0 : minDistance;
    }

    this.setData({
      isInside: isInside,
      distance: distance.toFixed(0)
    });

    // 如果围栏激活且开启了通知，检查是否需要发出警告
    if (fence.active && fence.notification && !isInside) {
      this.checkWarning();
    }
  },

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

  calculateDistanceToLine: function(lat, lon, lat1, lon1, lat2, lon2) {
    // 简化版计算点到线段的距离
    // 实际应用中可能需要更精确的算法
    const R = 6371000; // 地球半径，单位米

    // 将经纬度转换为弧度
    const latRad = this.deg2rad(lat);
    const lonRad = this.deg2rad(lon);
    const lat1Rad = this.deg2rad(lat1);
    const lon1Rad = this.deg2rad(lon1);
    const lat2Rad = this.deg2rad(lat2);
    const lon2Rad = this.deg2rad(lon2);

    // 简化计算，将地球表面的小区域近似为平面
    const x = R * Math.cos(latRad) * Math.cos(lonRad);
    const y = R * Math.cos(latRad) * Math.sin(lonRad);
    const z = R * Math.sin(latRad);

    const x1 = R * Math.cos(lat1Rad) * Math.cos(lon1Rad);
    const y1 = R * Math.cos(lat1Rad) * Math.sin(lon1Rad);
    const z1 = R * Math.sin(lat1Rad);

    const x2 = R * Math.cos(lat2Rad) * Math.cos(lon2Rad);
    const y2 = R * Math.cos(lat2Rad) * Math.sin(lon2Rad);
    const z2 = R * Math.sin(lat2Rad);

    // 计算点到线段的距离
    const A = x2 - x1;
    const B = y2 - y1;
    const C = z2 - z1;
    const D = x - x1;
    const E = y - y1;
    const F = z - z1;

    const dotProduct = A * D + B * E + C * F;
    const lengthSquared = A * A + B * B + C * C;

    let param = -1;
    if (lengthSquared !== 0) {
      param = dotProduct / lengthSquared;
    }

    let xx, yy, zz;

    if (param < 0) {
      xx = x1;
      yy = y1;
      zz = z1;
    } else if (param > 1) {
      xx = x2;
      yy = y2;
      zz = z2;
    } else {
      xx = x1 + param * A;
      yy = y1 + param * B;
      zz = z1 + param * C;
    }

    const dx = x - xx;
    const dy = y - yy;
    const dz = z - zz;

    return Math.sqrt(dx * dx + dy * dy + dz * dz);
  },

  isPointInPolygon: function(lat, lon, points) {
    // 射线法判断点是否在多边形内
    let isInside = false;
    const x = lon;
    const y = lat;

    for (let i = 0, j = points.length - 1; i < points.length; j = i++) {
      const xi = points[i].longitude;
      const yi = points[i].latitude;
      const xj = points[j].longitude;
      const yj = points[j].latitude;

      const intersect = ((yi > y) !== (yj > y)) &&
          (x < (xj - xi) * (y - yi) / (yj - yi) + xi);
      if (intersect) isInside = !isInside;
    }

    return isInside;
  },

  deg2rad: function(deg) {
    return deg * (Math.PI / 180);
  },

  checkWarning: function() {
    // 如果超出围栏且开启通知，发出警告
    if (!this.data.isInside && this.data.fence.notification && this.data.fence.active) {
      wx.showModal({
        title: '围栏警告',
        content: `轮椅已离开"${this.data.fence.name}"围栏区域，距离围栏边界${this.data.distance}米`,
        showCancel: false
      });
    }
  },

  toggleFenceStatus: function(e) {
    const active = e.detail.value;
    const fence = this.data.fence;
    fence.active = active;
    fenceStore.save({ ...fenceStore.get(fence.id), enabled: active });

    this.setData({
      fence: fence
    });

    // 实际应用中应该更新服务器数据
    wx.showToast({
      title: active ? '围栏已启用' : '围栏已禁用',
      icon: 'success'
    });
  },

  toggleNotification: function(e) {
    const notification = e.detail.value;
    const fence = this.data.fence;
    fence.notification = notification;
    fenceStore.save({ ...fenceStore.get(fence.id), exitNotification: notification });

    this.setData({
      fence: fence
    });

    // 实际应用中应该更新服务器数据
    wx.showToast({
      title: notification ? '提醒已开启' : '提醒已关闭',
      icon: 'success'
    });
  },

  zoomIn: function() {
    if (this.data.mapScale < 20) {
      this.setData({
        mapScale: this.data.mapScale + 1
      });
    }
  },

  zoomOut: function() {
    if (this.data.mapScale > 5) {
      this.setData({
        mapScale: this.data.mapScale - 1
      });
    }
  },

  moveToCurrentLocation: function() {
    // 获取当前位置并移动地图
    this.mapCtx = wx.createMapContext('fenceMap');
    this.mapCtx.moveToLocation();
  },

  editFence: function() {
    // 跳转到编辑围栏页面
    wx.navigateTo({
      url: `/pages/geofence/add?id=${this.data.fence.id}&edit=true`
    });
  },

  deleteFence: function() {
    // 弹出确认删除对话框
    wx.showModal({
      title: '确认删除',
      content: `确定要删除围栏"${this.data.fence.name}"吗？`,
      success: (res) => {
        if (res.confirm) {
          fenceStore.remove(this.data.fence.id);
          wx.showLoading({
            title: '删除中...',
          });

          setTimeout(() => {
            wx.hideLoading();
            wx.showToast({
              title: '删除成功',
              icon: 'success'
            });

            // 返回上一页
            wx.navigateBack();
          }, 1000);
        }
      }
    });
  },

  navigateToFence: function() {
    // 跳转到路线规划页面，导航到围栏位置
    const fence = this.data.fence;
    const latitude = fence.latitude || fence.points[0].latitude;
    const longitude = fence.longitude || fence.points[0].longitude;

    wx.navigateTo({
      url: `/pages/route/route?destination=${JSON.stringify({
        name: fence.name,
        address: fence.address,
        latitude: latitude,
        longitude: longitude
      })}`
    });
  }
});
