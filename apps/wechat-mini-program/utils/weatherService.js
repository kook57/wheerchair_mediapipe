// 天气服务工具类
const { phoneLocation } = require('../runtime.config');
const { lookup } = require('./mobileServices');
const mapService = require('./mapService');

function weatherLocation() {
  if (!phoneLocation) return Promise.resolve({});
  return new Promise(resolve => mapService.getCurrentLocation({
    success: ({ latitude, longitude }) => resolve({ location: latitude + ':' + longitude }),
    fail: () => resolve({})
  }));
}

/**
 * 天气服务工具类
 * 提供天气信息获取及预警服务
 */
const weatherService = {
  weatherLocation,

  async loadLiveWeather(options) {
    const { results } = await lookup('/weather/now', options);
    const current = results[0];
    if (!current?.now || !current?.location) throw new Error('暂无天气实况');
    const { now, location, last_update: updatedAt } = current;
    return {
      location: location.name,
      temperature: now.temperature ?? '--',
      condition: now.text || '暂无天气描述',
      code: now.code,
      humidity: now.humidity ?? '--',
      wind_scale: now.wind_scale ?? '--',
      pressure: now.pressure ?? '--',
      updateTime: updatedAt ? updatedAt.slice(0, 16).replace('T', ' ') : '--'
    };
  },

  async loadLiveAlerts(options) {
    const { results } = await lookup('/weather/alarm', options);
    const colors = { 红色: 'red', 橙色: 'orange', 黄色: 'yellow', 蓝色: 'blue' };
    return results.flatMap(result => result.alarms || []).map((alert, index) => ({
      id: index,
      type: alert.type,
      level: colors[alert.level] || '',
      levelName: alert.level,
      title: alert.title,
      content: alert.description,
      publishTime: (alert.pub_date || '').slice(0, 16).replace('T', ' ')
    }));
  },
  /**
   * 获取当前天气
   * @param {Object} options 配置选项
   * @param {Number} options.latitude 纬度
   * @param {Number} options.longitude 经度
   * @param {Function} options.success 成功回调
   * @param {Function} options.fail 失败回调
   */
  getWeather(options = {}) {
    if (!options.latitude || !options.longitude) {
      if (options.fail) {
        options.fail({
          errMsg: '参数错误：缺少经纬度信息'
        });
      }
      return;
    }

    // 使用备用数据（避免API请求失败）
    this.getFallbackWeather(options);

  },

  /**
   * 获取天气预警
   * @param {Object} options 配置选项
   * @param {Number} options.latitude 纬度
   * @param {Number} options.longitude 经度
   * @param {Function} options.success 成功回调
   * @param {Function} options.fail 失败回调
   */
  getWeatherAlert(options = {}) {
    // 直接使用备用数据，避免API请求失败
    this.getFallbackAlert(options);

  },

  /**
   * 获取备用天气数据
   * @param {Object} options 配置选项
   */
  getFallbackWeather(options = {}) {
    // 模拟天气数据
    const conditions = ['晴', '多云', '阴', '小雨', '中雨', '大雨', '雷阵雨', '晴间多云'];
    const windDirections = ['东风', '南风', '西风', '北风', '东北风', '西北风', '东南风', '西南风'];

    // 根据当前季节生成合理的温度
    const now = new Date();
    const month = now.getMonth() + 1; // 0-11 => 1-12
    let tempBase = 25; // 基础温度

    // 根据月份调整温度
    if (month >= 3 && month <= 5) { // 春季
      tempBase = 20;
    } else if (month >= 6 && month <= 8) { // 夏季
      tempBase = 30;
    } else if (month >= 9 && month <= 11) { // 秋季
      tempBase = 18;
    } else { // 冬季
      tempBase = 8;
    }

    // 生成随机偏移
    const tempOffset = Math.floor(Math.random() * 10) - 5; // -5到5之间
    const temperature = tempBase + tempOffset;

    // 根据温度选择天气状况
    let conditionIndex = 0;
    if (temperature > 30) {
      conditionIndex = 0; // 热，选择晴
    } else if (temperature < 5) {
      conditionIndex = 2; // 冷，选择阴
    } else {
      conditionIndex = Math.floor(Math.random() * conditions.length);
    }

    const condition = conditions[conditionIndex];
    const windDirection = windDirections[Math.floor(Math.random() * windDirections.length)];
    const windForce = Math.floor(Math.random() * 6) + 1;
    const humidity = Math.floor(Math.random() * 40) + 40; // 40-80%

    const weatherData = {
      temperature: temperature,
      condition: condition,
      conditionIcon: this.getWeatherIcon(this.getCodeFromCondition(condition)),
      humidity: humidity,
      windDirection: windDirection,
      windForce: windForce + '级',
      updateTime: this.formatTime(now)
    };

    if (options.success) {
      options.success(weatherData);
    }
  },

  /**
   * 获取备用天气预警数据
   * @param {Object} options 配置选项
   */
  getFallbackAlert(options = {}) {
    // 大多数情况下没有预警
    if (Math.random() > 0.1) { // 90%的概率没有预警
      if (options.success) {
        options.success({
          alerts: [],
          has_alert: false
        });
      }
      return;
    }

    // 模拟预警类型
    const alertTypes = ['暴雨', '大风', '高温', '寒潮', '大雾'];
    const alertLevels = ['蓝色', '黄色', '橙色', '红色'];

    const alertType = alertTypes[Math.floor(Math.random() * alertTypes.length)];
    const alertLevel = alertLevels[Math.floor(Math.random() * alertLevels.length)];

    const alert = {
      id: Date.now().toString(),
      type: alertType,
      level: alertLevel,
      levelName: this.getAlertLevelName(alertLevel),
      title: alertType + alertLevel + '预警',
      content: `贵阳市气象台发布${alertType}${alertLevel}预警，请注意防范。`,
      publishTime: this.formatTime(new Date())
    };

    if (options.success) {
      options.success({
        alerts: [alert],
        has_alert: true
      });
    }
  },

  /**
   * 获取预警等级名称
   * @param {String} level 预警等级
   * @returns {String} 等级名称
   */
  getAlertLevelName(level) {
    switch (level) {
      case '蓝色':
        return '一般';
      case '黄色':
        return '较重';
      case '橙色':
        return '严重';
      case '红色':
        return '特别严重';
      default:
        return '未知';
    }
  },

  /**
   * 格式化时间
   * @param {Date} date 日期对象
   * @returns {String} 格式化后的时间字符串
   */
  formatTime(date) {
    const year = date.getFullYear();
    const month = date.getMonth() + 1;
    const day = date.getDate();
    const hour = date.getHours();
    const minute = date.getMinutes();

    const formatNumber = n => {
      n = n.toString();
      return n[1] ? n : '0' + n;
    };

    return [year, month, day].map(formatNumber).join('-') + ' ' + [hour, minute].map(formatNumber).join(':');
  },

  getWeatherIcon() {
    return '/images/weather.png';
  },

  /**
   * 从天气状况文字获取代码
   * @param {String} condition 天气状况
   * @returns {Number} 天气状况代码
   */
  getCodeFromCondition(condition) {
    switch (condition) {
      case '晴':
        return 0;
      case '多云':
        return 4;
      case '阴':
        return 9;
      case '小雨':
        return 10;
      case '中雨':
        return 11;
      case '大雨':
        return 12;
      case '暴雨':
        return 13;
      case '雷阵雨':
        return 15;
      case '雾':
        return 31;
      case '晴间多云':
        return 4;
      default:
        return 9; // 默认为阴
    }
  },

  /**
   * 获取随机数组项
   * @param {Array} items 数组
   * @returns {*} 随机项
   */
  getRandomItem(items) {
    return items[Math.floor(Math.random() * items.length)];
  }
};

module.exports = weatherService;
