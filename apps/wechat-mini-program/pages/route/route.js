const previewMap = require('../../utils/mapService');
const { mapApi, phoneLocation } = require('../../runtime.config');
// pages/route/route.js
const app = getApp()

Page({
  /**
   * 页面的初始数据
   */
  data: {
    mapApi,
    phoneLocation,
    latitude: 26.571231, // 贵州师范学院默认坐标
    longitude: 106.671631,
    scale: 14,
    markers: [],
    polyline: [],
    includePoints: [],
    isNavigating: false,
    startLocation: {
      name: '',
      address: '',
      latitude: 0,
      longitude: 0
    },
    endLocation: {
      name: '',
      address: '',
      latitude: 0,
      longitude: 0
    },
    routeDistance: '0.0',
    routeDuration: '0',
    routeSteps: [],
    hasRoute: false,
    showDestinationModal: false,
    showSaveLocationModal: false,
    newLocationName: '',
    recentDestinations: [],
    homeLocation: null
  },

  /**
   * 生命周期函数--监听页面加载
   */
  onLoad(options) {
    // 检查是否从其他页面传入了目的地参数
    if (options.destination) {
      try {
        const destination = JSON.parse(options.destination);
        this.setData({
          endLocation: destination
        });
      } catch (e) {
        console.error('解析目的地参数失败', e);
      }
    } else if (options.lat && options.lon) {
      // 处理从其他页面传入的坐标
      const latitude = parseFloat(options.lat);
      const longitude = parseFloat(options.lon);
      const name = options.name || '目的地';

      this.setData({
        endLocation: {
          latitude: latitude,
          longitude: longitude,
          name: name,
          address: name
        }
      });

      // 更新标记
      this.setData({
        markers: this.updateMarkers('end', {
          latitude: latitude,
          longitude: longitude,
          name: name
        })
      });
    } else if (options.mode === 'charging') {
      // 如果是充电模式，自动寻找最近的充电站
      this.findNearestChargingStation();
    }

    // 获取当前位置
    this.getCurrentLocation();

    // 加载保存的位置
    this.loadSavedLocations();

    // 检查是否有家庭位置
    const homeLocation = wx.getStorageSync('homeLocation');
    if (homeLocation) {
      this.setData({
        homeLocation: homeLocation
      });
    }
  },

  /**
   * 生命周期函数--监听页面显示
   */
  onShow() {
    // 如果正在导航，启动定时器更新位置
    if (this.data.isNavigating) {
      this.startLocationUpdateTimer();
    }
  },

  onHide() {
    if (this.locationUpdateTimer) {
      clearInterval(this.locationUpdateTimer);
      this.locationUpdateTimer = null;
    }
  },

  onUnload() {
    this.onHide();
    this.routeRequestId = (this.routeRequestId || 0) + 1;
  },

  /**
   * 生命周期函数--监听页面初次渲染完成
   */
  onReady() {
    // 创建地图上下文
    this.mapContext = wx.createMapContext('map');

    // 确保地图控件显示
    setTimeout(() => {
      this.mapContext.includePoints({
        points: [{
          latitude: this.data.latitude,
          longitude: this.data.longitude
        }],
        padding: [80, 80, 80, 80]
      });
    }, 500);
  },

  // 获取当前位置
  getCurrentLocation() {
    wx.showLoading({
      title: '定位中...'
    });

    const mapService = require('../../utils/mapService');

    mapService.getCurrentLocation({
      success: (res) => {
        const latitude = res.latitude;
        const longitude = res.longitude;

        // 更新地图位置
        this.setData({
          latitude: latitude,
          longitude: longitude
        });

        wx.hideLoading();
        this.setCurrentStart(latitude, longitude);
      },
      fail: (err) => {
        console.error('获取位置失败', err);
        wx.hideLoading();
        wx.showToast({
          title: '获取位置失败，请检查定位权限',
          icon: 'none',
          duration: 2000
        });

        // 使用默认位置（贵州师范学院）
        this.setData({
          latitude: 26.571231,
          longitude: 106.671631
        });

        // 创建地图上下文
        this.mapContext = wx.createMapContext('map');
      }
    });
  },

  setCurrentStart(latitude, longitude) {
    if (this.manualStart || !Number.isFinite(latitude) || !Number.isFinite(longitude)) return;
    const startLocation = { latitude, longitude, name: phoneLocation ? '手机位置' : '演示起点',
      address: latitude.toFixed(5) + ', ' + longitude.toFixed(5) };
    this.setData({ startLocation, markers: this.updateMarkers('start', startLocation) });
    previewMap.getAddressByLocation({
      latitude, longitude,
      success: ({ address }) => {
        if (!this.manualStart && this.data.startLocation.latitude === latitude &&
            this.data.startLocation.longitude === longitude) {
          this.setData({ 'startLocation.address': address });
        }
      }
    });
    if (this.data.endLocation.name) this.calculateRoute();
  },

  // 更新标记点
  updateMarkers(type, location) {
    if (!location || !location.latitude || !location.longitude) {
      console.error('更新标记点失败：无效的位置数据', location);
      return this.data.markers; // 返回原始标记，不做更改
    }

    try {
      let markers = [...this.data.markers];

      // 查找已有的标记
      const index = markers.findIndex(item => item.id === (type === 'start' ? 1 : 2));

      const marker = {
        id: type === 'start' ? 1 : 2,
        latitude: location.latitude,
        longitude: location.longitude,
        title: location.name || (type === 'start' ? '当前位置' : '目的地'),
        iconPath: type === 'start' ? '/images/start.png' : '/images/destination.png',
        width: 30,
        height: 30,
        callout: {
          content: location.name || (type === 'start' ? '当前位置' : '目的地'),
          color: '#000000',
          fontSize: 14,
          borderRadius: 4,
          bgColor: '#ffffff',
          padding: 5,
          display: 'BYCLICK'
        }
      };

      if (index !== -1) {
        markers[index] = marker;
      } else {
        markers.push(marker);
      }

      return markers;
    } catch (error) {
      console.error('更新标记点出错', error);
      return this.data.markers; // 出错时返回原始标记
    }
  },

  // 计算路线
  chooseStartOnMap() {
    wx.chooseLocation({
      success: ({ latitude, longitude, name, address }) => {
        this.manualStart = true;
        const startLocation = { latitude, longitude, name: name || '所选起点', address };
        this.setData({ startLocation, markers: this.updateMarkers('start', startLocation) });
        if (this.data.endLocation.name) this.calculateRoute();
      },
      fail: error => {
        if (!(error.errMsg || '').includes('cancel')) wx.showToast({ title: '无法打开地图选点', icon: 'none' });
      }
    });
  },

  calculateRoute() {
    const { startLocation, endLocation } = this.data;

    if (!startLocation.name || !endLocation.name) {
      wx.showToast({
        title: '起点或终点位置不完整',
        icon: 'none'
      });
      return;
    }

    wx.showLoading({
      title: '路线规划中...'
    });
    const requestId = (this.routeRequestId || 0) + 1;
    this.routeRequestId = requestId;
    this.setData({ polyline: [], hasRoute: false });

    const mapService = require('../../utils/mapService');

    // 调用路线规划API
    mapService.calculateRoute({
      from: {
        latitude: startLocation.latitude,
        longitude: startLocation.longitude
      },
      to: {
        latitude: endLocation.latitude,
        longitude: endLocation.longitude
      },
      success: (routeInfo) => {
        if (this.routeRequestId !== requestId) return;
        wx.hideLoading();

        // 提取路线点
        const polyline = routeInfo.polyline;
        const includePoints = polyline[0].points;

        // 计算距离和时间
        const distance = routeInfo.distance;
        const duration = routeInfo.duration;

        this.setData({
          polyline: polyline,
          includePoints: includePoints,
          hasRoute: true,
          routeDistance: distance,
          routeDuration: duration,
          routeSteps: routeInfo.steps
        });

        // 调整地图视野以包含所有点
        if (this.mapContext) {
          this.mapContext.includePoints({
            points: includePoints,
            padding: [80, 80, 80, 80]
          });
        }
      },
      fail: (err) => {
        if (this.routeRequestId !== requestId) return;
        wx.hideLoading();
        wx.showToast({
          title: err.errMsg || '路线规划失败',
          icon: 'none'
        });
      }
    });
  },

  // 清除路线
  clearRoute() {
    this.routeRequestId = (this.routeRequestId || 0) + 1;
    wx.hideLoading();
    this.setData({
      polyline: [],
      hasRoute: false,
      routeDistance: '0.0',
      routeDuration: '0',
      routeSteps: [],
      isNavigating: false
    });

    // 清除导航计时器
    if (this.locationUpdateTimer) {
      clearInterval(this.locationUpdateTimer);
      this.locationUpdateTimer = null;
    }
  },

  // 开始/停止导航
  toggleNavigation() {
    if (!this.data.hasRoute) {
      return;
    }

    const isNavigating = !this.data.isNavigating;

    this.setData({
      isNavigating: isNavigating
    });

    if (isNavigating) {
      // 开始导航
      wx.showToast({
        title: '正在跟随手机位置',
        icon: 'success'
      });

      // 调整比例
      this.setData({
        scale: 18
      });

      // 启动位置更新定时器
      this.startLocationUpdateTimer();
    } else {
      // 停止导航
      wx.showToast({
        title: '已停止跟随',
        icon: 'none'
      });

      // 清除定时器
      if (this.locationUpdateTimer) {
        clearInterval(this.locationUpdateTimer);
        this.locationUpdateTimer = null;
      }
    }
  },

  // 开始位置更新定时器
  startLocationUpdateTimer() {
    // 清除可能存在的计时器
    if (this.locationUpdateTimer) {
      clearInterval(this.locationUpdateTimer);
      this.locationUpdateTimer = null;
    }

    const mapService = require('../../utils/mapService');

    // 创建新的计时器
    this.locationUpdateTimer = setInterval(() => {
      mapService.getCurrentLocation({
        success: (res) => {
          const { latitude, longitude } = res;
          const { endLocation } = this.data;

          // 更新当前位置和起点位置
          this.setData({
            latitude: latitude,
            longitude: longitude,
            markers: this.updateMarkers('start', {
              latitude: latitude,
              longitude: longitude,
              name: '当前位置'
            })
          });

          // 确保地图跟随当前位置
          if (this.mapContext) {
            this.mapContext.moveToLocation();
          }

          // 计算到终点的距离
          const distance = this.calculateDistance(
            latitude,
            longitude,
            endLocation.latitude,
            endLocation.longitude
          );

          // 如果距离小于50米，认为已到达目的地
          if (distance < 0.05) {
            // 停止导航
            this.setData({
              isNavigating: false
            });

            // 清除定时器
            clearInterval(this.locationUpdateTimer);
            this.locationUpdateTimer = null;

            wx.showModal({
              title: '已到达目的地',
              content: '您已到达' + endLocation.name,
              showCancel: false
            });
          }
        },
        fail: (err) => {
          console.error('导航中获取位置失败', err);
          // 导航失败时不要立即停止，可能是临时性错误
          wx.showToast({
            title: '位置更新失败',
            icon: 'none',
            duration: 1000
          });
        }
      });
    }, 5000); // 每5秒更新一次位置，提高导航精度
  },

  // 计算两点之间的距离（单位：公里）
  calculateDistance(lat1, lng1, lat2, lng2) {
    const R = 6371; // 地球半径，单位千米
    const dLat = this.deg2rad(lat2 - lat1);
    const dLng = this.deg2rad(lng2 - lng1);
    const a =
      Math.sin(dLat/2) * Math.sin(dLat/2) +
      Math.cos(this.deg2rad(lat1)) * Math.cos(this.deg2rad(lat2)) *
      Math.sin(dLng/2) * Math.sin(dLng/2);
    const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1-a));
    const distance = R * c;
    return distance;
  },

  // 将角度转换为弧度
  deg2rad(deg) {
    return deg * (Math.PI/180);
  },

  // 放大地图
  zoomIn() {
    let scale = this.data.scale;
    if (scale < 20) {
      this.setData({
        scale: scale + 1
      });
    }
  },

  // 缩小地图
  zoomOut() {
    let scale = this.data.scale;
    if (scale > 3) {
      this.setData({
        scale: scale - 1
      });
    }
  },

  // 移动到当前位置
  moveToCurrentLocation() {
    if (this.mapContext) {
      this.mapContext.moveToLocation();
    } else {
      this.mapContext = wx.createMapContext('map');
      setTimeout(() => {
        this.mapContext.moveToLocation();
      }, 300);
    }
  },

  // 寻找最近的充电站
  findNearestChargingStation() {
    wx.showLoading({
      title: '查找充电站...'
    });

    const mapService = require('../../utils/mapService');

    // 获取当前位置
    mapService.getCurrentLocation({
      success: (res) => {
        const latitude = res.latitude;
        const longitude = res.longitude;

        // 搜索附近的充电站
        mapService.searchNearby({
          latitude: latitude,
          longitude: longitude,
          keyword: '充电站',
          radius: 1000, // 1公里范围内
          success: (places) => {
            wx.hideLoading();

            if (places && places.length > 0) {
              // 找到最近的充电站
              const station = places[0];

              // 设置为目的地
              this.setData({
                endLocation: {
                  latitude: station.latitude,
                  longitude: station.longitude,
                  name: station.title,
                  address: station.address
                },
                markers: this.updateMarkers('end', {
                  latitude: station.latitude,
                  longitude: station.longitude,
                  name: station.title
                })
              });

              // 计算路线
              if (this.data.startLocation.latitude) {
                this.calculateRoute();
              }

              wx.showToast({
                title: '已找到最近充电站',
                icon: 'success'
              });
            } else {
              wx.showToast({
                title: '附近未找到充电站',
                icon: 'none'
              });
            }
          },
          fail: (err) => {
            wx.hideLoading();
            wx.showToast({
              title: '查找充电站失败',
              icon: 'none'
            });
            console.error('搜索充电站失败', err);
          }
        });
      },
      fail: (err) => {
        wx.hideLoading();
        wx.showToast({
          title: '获取位置失败',
          icon: 'none'
        });
        console.error('获取位置失败', err);
      }
    });
  },

  // 打开目的地选择弹窗
  openDestinationModal() {
    this.setData({
      showDestinationModal: true
    });
  },

  // 关闭目的地选择弹窗
  closeDestinationModal() {
    this.setData({
      showDestinationModal: false
    });
  },

  // 在地图上选择位置
  chooseOnMap() {
    wx.chooseLocation({
      success: (res) => {
        const { latitude, longitude, name, address } = res;

        // 设置终点
        this.setData({
          endLocation: {
            latitude,
            longitude,
            name: name || '所选位置',
            address: address || '未知地址'
          },
          markers: this.updateMarkers('end', {
            latitude,
            longitude,
            name: name || '所选位置'
          })
        });

        // 如果起点已设置，计算路线
        if (this.data.startLocation.name) {
          this.calculateRoute();
        }
      }
    });

    this.closeDestinationModal();
  },

  // 打开保存位置弹窗
  openSaveLocationModal() {
    this.setData({
      showSaveLocationModal: true
    });
  },

  // 关闭保存位置弹窗
  closeSaveLocationModal() {
    this.setData({
      showSaveLocationModal: false,
      newLocationName: ''
    });
  },

  // 位置名称输入
  onLocationNameInput(e) {
    this.setData({
      newLocationName: e.detail.value
    });
  },

  // 保存当前位置
  saveCurrentLocation() {
    const { startLocation } = this.data;

    if (!startLocation.latitude) {
      wx.showToast({
        title: '位置信息不完整',
        icon: 'none'
      });
      return;
    }

    this.openSaveLocationModal();
  },

  // 确认保存位置
  confirmSaveLocation() {
    const { startLocation, newLocationName } = this.data;

    if (!newLocationName.trim()) {
      wx.showToast({
        title: '请输入位置名称',
        icon: 'none'
      });
      return;
    }

    const location = {
      ...startLocation,
      name: newLocationName
    };

    this.saveLocation(location);
    this.closeSaveLocationModal();
  },

  // 加载保存的位置
  loadSavedLocations() {
    const savedLocations = wx.getStorageSync('savedLocations') || [];
    this.setData({
      recentDestinations: savedLocations
    });
  },

  // 保存位置到本地
  saveLocation(location) {
    let savedLocations = wx.getStorageSync('savedLocations') || [];

    // 检查是否已存在
    const index = savedLocations.findIndex(item =>
      item.latitude === location.latitude &&
      item.longitude === location.longitude
    );

    if (index !== -1) {
      // 更新名称
      savedLocations[index].name = location.name;
    } else {
      // 添加到列表
      savedLocations.unshift(location);
    }

    // 限制数量
    if (savedLocations.length > 10) {
      savedLocations = savedLocations.slice(0, 10);
    }

    // 保存
    wx.setStorageSync('savedLocations', savedLocations);

    // 更新数据
    this.setData({
      recentDestinations: savedLocations
    });

    // 询问是否设为家庭位置
    wx.showModal({
      title: '设为家庭位置',
      content: '是否将该位置设为家庭位置？设置后可以使用一键返航功能。',
      success: (res) => {
        if (res.confirm) {
          // 设置为家庭位置
          wx.setStorageSync('homeLocation', location);
          this.setData({
            homeLocation: location
          });

          wx.showToast({
            title: '已设为家庭位置',
            icon: 'success'
          });
        }
      }
    });
  },

  // 选择保存的位置
  chooseRecentDestination(e) {
    const index = e.currentTarget.dataset.index;
    const location = this.data.recentDestinations[index];

    this.setData({
      endLocation: location
    });

    // 如果起点已设置，计算路线
    if (this.data.startLocation.name) {
      this.calculateRoute();
    }

    this.closeDestinationModal();
  },

  // 一键返航
  autoReturnHome() {
    wx.showLoading({
      title: '规划返航路线...'
    });

    const homeLocation = this.data.homeLocation || wx.getStorageSync('homeLocation');

    if (!homeLocation || !homeLocation.latitude || !homeLocation.longitude) {
      wx.hideLoading();
      wx.showModal({
        title: '未设置家庭位置',
        content: '请先保存一个位置并设为家庭位置，以便使用一键返航功能。',
        showCancel: false
      });
      return;
    }

    // 获取当前位置作为起点
    previewMap.getCurrentLocation({
      type: 'gcj02',
      success: (res) => {
        const { latitude, longitude } = res;

        // 更新起点位置
        this.setData({
          startLocation: {
            latitude: latitude,
            longitude: longitude,
            name: '当前位置',
            address: '当前位置'
          },
          markers: this.updateMarkers('start', {
            latitude: latitude,
            longitude: longitude,
            name: '当前位置'
          })
        });

        // 设置终点为家庭位置
        this.setData({
          endLocation: homeLocation,
          markers: this.updateMarkers('end', {
            latitude: homeLocation.latitude,
            longitude: homeLocation.longitude,
            name: homeLocation.name || '家'
          })
        });

        // 计算路线
        setTimeout(() => {
          this.calculateRoute();
          wx.hideLoading();

          wx.showToast({
            title: '返航路线已规划',
            icon: 'success'
          });
        }, 500);
      },
      fail: (err) => {
        console.error('一键返航获取位置失败', err);
        wx.hideLoading();
        wx.showToast({
          title: '获取当前位置失败',
          icon: 'none'
        });
      }
    });
  },

  // 地图事件处理
  onRegionChange(e) {
    // 处理地图区域变化
    if (e.type === 'end' && this.data.isNavigating) {
      // 如果在导航中，自动调整地图视角
      this.setData({
        scale: 18
      });
    }
  },

  // 分享
  onShareAppMessage() {
    return {
      title: '轮椅返航规划',
      path: '/pages/route/route'
    };
  },

  // 打开外部导航应用
  openExternalNav() {
    if (!this.data.hasRoute || !this.data.endLocation.latitude || !this.data.endLocation.longitude) {
      wx.showToast({
        title: '请先设置目的地',
        icon: 'none'
      });
      return;
    }

    // 显示导航应用选择
    wx.showActionSheet({
      itemList: ['高德地图导航', '微信内置导航', '百度地图导航'],
      success: (res) => {
        const endLocation = this.data.endLocation;
        const startLocation = this.data.startLocation;

        switch (res.tapIndex) {
          case 0: // 高德地图
            // 构造高德地图URL Scheme
            const amapUrl = `amapuri://route/plan/?slat=${startLocation.latitude}&slon=${startLocation.longitude}&sname=当前位置&dlat=${endLocation.latitude}&dlon=${endLocation.longitude}&dname=${endLocation.name}&dev=0&t=0`;

            // 尝试打开高德地图应用
            wx.showModal({
              title: '打开高德地图',
              content: '将使用高德地图进行导航，如未安装可能会跳转到应用商店',
              confirmText: '打开',
              cancelText: '取消',
              success: (result) => {
                if (result.confirm) {
                  wx.setClipboardData({
                    data: amapUrl,
                    success: () => {
                      wx.showToast({
                        title: '导航链接已复制，请手动打开高德地图',
                        icon: 'none',
                        duration: 3000
                      });
                    }
                  });
                }
              }
            });
            break;
          case 1: // 微信内置导航
            // 使用微信内置地图
            wx.openLocation({
              latitude: endLocation.latitude,
              longitude: endLocation.longitude,
              name: endLocation.name,
              address: endLocation.address,
              scale: 18
            });
            break;
          case 2: // 百度地图
            // 百度地图URL Scheme
            const bdMapUrl = `baidumap://map/direction?origin=${startLocation.latitude},${startLocation.longitude}&destination=${endLocation.latitude},${endLocation.longitude}&mode=driving&src=wheelchair`;

            // 尝试打开百度地图应用
            wx.showModal({
              title: '打开百度地图',
              content: '将使用百度地图进行导航，如未安装可能会跳转到应用商店',
              confirmText: '打开',
              cancelText: '取消',
              success: (result) => {
                if (result.confirm) {
                  wx.setClipboardData({
                    data: bdMapUrl,
                    success: () => {
                      wx.showToast({
                        title: '导航链接已复制，请手动打开百度地图',
                        icon: 'none',
                        duration: 3000
                      });
                    }
                  });
                }
              }
            });
            break;
        }
      }
    });
  },
})
