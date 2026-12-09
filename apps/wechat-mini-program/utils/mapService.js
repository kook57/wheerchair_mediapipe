// 本机预览使用固定位置和直线，实际查询交给 Flask 中转腾讯地图接口。
const { mapApi, phoneLocation } = require('../runtime.config');
const { lookup } = require('./mobileServices');

const previewLocation = { latitude: 26.64095, longitude: 106.79659 };
let locationListener = null;

function pointString(point) {
  return point.latitude + ',' + point.longitude;
}

function decodePolyline(deltas) {
  if (!Array.isArray(deltas) || deltas.length < 4 || deltas.length % 2 ||
      deltas.some(value => typeof value !== 'number' || !Number.isFinite(value))) {
    throw new Error('地图服务未返回有效的路线');
  }
  const points = [];
  let latitude = deltas[0];
  let longitude = deltas[1];
  points.push({ latitude, longitude });
  for (let i = 2; i < deltas.length; i += 2) {
    latitude += deltas[i] / 1000000;
    longitude += deltas[i + 1] / 1000000;
    points.push({ latitude, longitude });
  }
  return points;
}

function report(request, success, fail) {
  request.then(value => success?.(value), error => fail?.({ errMsg: error.message }));
}

const mapService = {
  getCurrentLocation({ success, complete, fail } = {}) {
    if (phoneLocation) {
      wx.getLocation({ type: 'gcj02', success, complete, fail });
      return;
    }
    const location = { ...previewLocation, speed: 0, accuracy: 0 };
    success?.(location);
    complete?.(location);
  },

  startLocationChangeListening(listener, fail) {
    if (!phoneLocation || locationListener) return;
    locationListener = listener;
    wx.onLocationChange(listener);
    wx.startLocationUpdate({
      type: 'gcj02',
      fail: error => {
        if (locationListener !== listener) return;
        wx.offLocationChange(listener);
        locationListener = null;
        fail?.(error);
      }
    });
  },

  stopLocationChangeListening() {
    if (!locationListener) return;
    wx.offLocationChange(locationListener);
    locationListener = null;
    wx.stopLocationUpdate({});
  },

  getAddressByLocation({ latitude, longitude, success, fail } = {}) {
    if (mapApi) {
      report(lookup('/address', { location: pointString({ latitude, longitude }) }).then(({ result }) => ({
        address: result.address, city: result.address_component?.city, district: result.address_component?.district,
        latitude, longitude
      })), success, fail);
      return;
    }
    if (phoneLocation) {
      success?.({ address: pointString({ latitude, longitude }), district: '手机位置', latitude, longitude });
      return;
    }
    success?.({ address: '演示位置', city: '贵阳', district: '演示位置', latitude, longitude });
  },

  /**
   * 路线规划
   * @param {Object} options 配置选项
   * @param {Object} options.from 起点坐标 {latitude, longitude}
   * @param {Object} options.to 终点坐标 {latitude, longitude}
   * @param {Function} options.success 成功回调
   * @param {Function} options.fail 失败回调
   */
  calculateRoute({ from, to, success, fail } = {}) {
    if (!from || !to) {
      fail?.({ errMsg: '缺少起点或终点' });
      return;
    }
    if (mapApi) {
      report(lookup('/route', { from: pointString(from), to: pointString(to) }).then(({ result }) => {
        const route = result?.routes?.[0];
        if (!route || !Number.isFinite(route.distance) || !Number.isFinite(route.duration)) {
          throw new Error('未找到可用路线');
        }
        return {
          polyline: [{ points: decodePolyline(route.polyline), color: '#0078D7', width: 6 }],
          distance: (route.distance / 1000).toFixed(1),
          duration: Math.round(route.duration),
          steps: (route.steps || []).map(step => ({
            instructions: step.instruction, distance: step.distance, duration: step.duration
          }))
        };
      }), success, fail);
      return;
    }
    const radians = degrees => degrees * Math.PI / 180;
    const deltaLat = radians(to.latitude - from.latitude);
    const deltaLon = radians(to.longitude - from.longitude);
    const arc = Math.sin(deltaLat / 2) ** 2 + Math.cos(radians(from.latitude)) *
      Math.cos(radians(to.latitude)) * Math.sin(deltaLon / 2) ** 2;
    const kilometers = 12742 * Math.asin(Math.min(1, Math.sqrt(arc)));
    const distance = kilometers.toFixed(1);
    const duration = Math.round(kilometers * 15);
    success?.({
      polyline: [{ points: [from, to], color: '#0078D7', width: 6, dottedLine: true }],
      distance, duration, steps: [{ instructions: '直线演示，请勿用于导航', distance, duration }]
    });
  },

  /**
   * 搜索附近地点
   * @param {Object} options 配置选项
   * @param {Number} options.latitude 纬度
   * @param {Number} options.longitude 经度
   * @param {String} options.keyword 搜索关键词
   * @param {Number} options.radius 搜索半径，单位：米，默认1000
   * @param {Function} options.success 成功回调
   * @param {Function} options.fail 失败回调
   */
  searchNearby({ latitude, longitude, keyword, success, fail } = {}) {
    if (mapApi) {
      report(lookup('/nearby', { location: pointString({ latitude, longitude }), keyword }).then(({ data }) =>
        (data || []).map(place => ({
          latitude: place.location.lat, longitude: place.location.lng, title: place.title, address: place.address
        }))
      ), success, fail);
      return;
    }
    success?.([{ latitude: latitude + 0.002, longitude: longitude + 0.001,
      title: (keyword || '地点') + '（演示）', address: '演示地点' }]);
  }
};

module.exports = mapService;
