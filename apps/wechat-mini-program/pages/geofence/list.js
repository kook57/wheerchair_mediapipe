const app = getApp();

Page({
  data: {
    fences: [],
    loading: false,
    currentLocation: {
      latitude: 26.571231,
      longitude: 106.671631,
      address: '贵州师范学院'
    },
    insideFence: false,
    nearestFence: null,
    distance: 0
  },

  onLoad: function() {
    this.loadGeofences();
    this.startLocationUpdates();
  },

  onShow: function() {
    // 页面显示时刷新数据
    this.loadGeofences();
    this.checkGeofenceStatus();
  },

  onUnload: function() {
    // 页面卸载时清除定时器
    if (this.locationTimer) {
      clearInterval(this.locationTimer);
    }
  },

  // 加载电子围栏数据
  loadGeofences: function() {
    this.setData({ loading: true });

    // 模拟从服务器获取围栏数据
    setTimeout(() => {
      const fences = [
        {
          id: '1',
          name: '家',
          type: '圆形',
          radius: 200,
          latitude: 26.570231,
          longitude: 106.670631,
          address: '贵阳市乌当区高新路98号',
          active: true,
          notification: true
        },
        {
          id: '2',
          name: '学校',
          type: '圆形',
          radius: 300,
          latitude: 26.571231,
          longitude: 106.671631,
          address: '贵州师范学院',
          active: true,
          notification: true
        },
        {
          id: '3',
          name: '医院',
          type: '多边形',
          points: [
            { latitude: 26.572231, longitude: 106.672631 },
            { latitude: 26.573231, longitude: 106.673631 },
            { latitude: 26.574231, longitude: 106.672631 }
          ],
          address: '乌当区人民医院',
          active: false,
          notification: false
        }
      ];

      this.setData({
        fences: fences,
        loading: false
      });

      this.checkGeofenceStatus();
    }, 500);
  },

  // 启动位置更新
  startLocationUpdates: function() {
    // 清除可能存在的旧定时器
    if (this.locationTimer) {
      clearInterval(this.locationTimer);
    }

    // 首次获取位置
    this.getCurrentLocation();

    // 设置定时器定期更新位置和围栏状态
    this.locationTimer = setInterval(() => {
      this.getCurrentLocation();
      this.checkGeofenceStatus();
    }, 10000); // 每10秒更新一次
  },

  // 获取当前位置
  getCurrentLocation: function() {
    // 模拟获取位置，实际应用中应使用 wx.getLocation
    const randomOffset = (Math.random() - 0.5) * 0.002; // 随机偏移，模拟移动

    this.setData({
      currentLocation: {
        latitude: 26.571231 + randomOffset,
        longitude: 106.671631 + randomOffset,
        address: '贵州师范学院附近'
      }
    });
  },

  // 检查围栏状态
  checkGeofenceStatus: function() {
    if (!this.data.fences.length) return;

    let insideFence = false;
    let nearestFence = null;
    let minDistance = Infinity;

    // 检查是否在任何围栏内部
    this.data.fences.forEach(fence => {
      if (!fence.active) return;

      let inside = false;
      let distance = 0;

      if (fence.type === '圆形') {
        distance = this.calculateDistance(
          this.data.currentLocation.latitude,
          this.data.currentLocation.longitude,
          fence.latitude,
          fence.longitude
        );
        inside = distance <= fence.radius;
      } else if (fence.type === '多边形') {
        inside = this.isPointInPolygon(
          this.data.currentLocation.latitude,
          this.data.currentLocation.longitude,
          fence.points
        );
        // 对于多边形，计算到边界的最短距离（简化计算，仅计算到中心的距离）
        const center = this.calculatePolygonCenter(fence.points);
        distance = this.calculateDistance(
          this.data.currentLocation.latitude,
          this.data.currentLocation.longitude,
          center.latitude,
          center.longitude
        );
      }

      // 更新最近的围栏
      if (distance < minDistance) {
        minDistance = distance;
        nearestFence = {
          ...fence,
          distance: distance
        };
      }

      // 如果在任一围栏内部，设置 insideFence 为 true
      if (inside) {
        insideFence = true;
      }
    });

    this.setData({
      insideFence: insideFence,
      nearestFence: nearestFence,
      distance: minDistance
    });

    // 检查是否需要发送警告
    this.checkWarningStatus();
  },

  // 计算两点之间的距离（米）
  calculateDistance: function(lat1, lon1, lat2, lon2) {
    const R = 6371e3; // 地球半径，单位米
    const φ1 = lat1 * Math.PI / 180;
    const φ2 = lat2 * Math.PI / 180;
    const Δφ = (lat2 - lat1) * Math.PI / 180;
    const Δλ = (lon2 - lon1) * Math.PI / 180;

    const a = Math.sin(Δφ/2) * Math.sin(Δφ/2) +
              Math.cos(φ1) * Math.cos(φ2) *
              Math.sin(Δλ/2) * Math.sin(Δλ/2);
    const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1-a));

    return R * c; // 返回距离，单位米
  },

  // 计算多边形中心点
  calculatePolygonCenter: function(points) {
    let sumLat = 0;
    let sumLon = 0;

    points.forEach(point => {
      sumLat += point.latitude;
      sumLon += point.longitude;
    });

    return {
      latitude: sumLat / points.length,
      longitude: sumLon / points.length
    };
  },

  // 判断点是否在多边形内部
  isPointInPolygon: function(lat, lon, points) {
    let inside = false;

    for (let i = 0, j = points.length - 1; i < points.length; j = i++) {
      const xi = points[i].longitude;
      const yi = points[i].latitude;
      const xj = points[j].longitude;
      const yj = points[j].latitude;

      const intersect = ((yi > lat) !== (yj > lat)) &&
        (lon < (xj - xi) * (lat - yi) / (yj - yi) + xi);

      if (intersect) inside = !inside;
    }

    return inside;
  },

  // 检查警告状态
  checkWarningStatus: function() {
    const { insideFence, nearestFence } = this.data;

    // 如果不在任何围栏内，且有设置通知的围栏
    if (!insideFence && nearestFence && nearestFence.notification) {
      // 如果距离小于预警距离（50米），则发出预警
      if (nearestFence.distance < 50) {
        wx.showToast({
          title: `即将离开安全区域 "${nearestFence.name}"`,
          icon: 'none',
          duration: 3000
        });
      }
      // 如果已经离开围栏较远，显示警告
      else if (nearestFence.distance > 100) {
        wx.showModal({
          title: '警告',
          content: `轮椅已离开安全区域 "${nearestFence.name}"，请注意安全！`,
          showCancel: false
        });
      }
    }
  },

  // 前往添加围栏页面
  navigateToAdd: function() {
    wx.navigateTo({
      url: '/pages/geofence/add'
    });
  },

  // 查看围栏详情
  viewFenceDetails: function(e) {
    const fenceId = e.currentTarget.dataset.id;
    wx.navigateTo({
      url: `/pages/geofence/detail?id=${fenceId}`
    });
  },

  // 切换围栏状态
  toggleFenceStatus: function(e) {
    const fenceId = e.currentTarget.dataset.id;
    const fences = this.data.fences.map(fence => {
      if (fence.id === fenceId) {
        return {
          ...fence,
          active: !fence.active
        };
      }
      return fence;
    });

    this.setData({ fences });
    this.checkGeofenceStatus();

    wx.showToast({
      title: '状态已更新',
      icon: 'success'
    });
  },

  // 编辑围栏
  editFence: function(e) {
    const fenceId = e.currentTarget.dataset.id;
    wx.navigateTo({
      url: `/pages/geofence/edit?id=${fenceId}`
    });
  },

  // 删除围栏
  deleteFence: function(e) {
    const fenceId = e.currentTarget.dataset.id;

    wx.showModal({
      title: '确认删除',
      content: '您确定要删除这个电子围栏吗？',
      success: (res) => {
        if (res.confirm) {
          const fences = this.data.fences.filter(fence => fence.id !== fenceId);
          this.setData({ fences });
          this.checkGeofenceStatus();

          wx.showToast({
            title: '删除成功',
            icon: 'success'
          });
        }
      }
    });
  },

  // 导航至围栏
  navigateToFence: function(e) {
    const fenceId = e.currentTarget.dataset.id;
    const fence = this.data.fences.find(f => f.id === fenceId);

    if (fence) {
      // 在实际应用中，应使用微信提供的导航API
      // 这里简单地跳转到路线规划页面
      wx.navigateTo({
        url: `/pages/route/route?lat=${fence.latitude}&lon=${fence.longitude}&name=${fence.name}`
      });
    }
  }
});
