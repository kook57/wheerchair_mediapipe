// 登录状态检查工具
const userManager = require('./userManager');

/**
 * 登录状态检查工具
 * 用于在页面加载时检查用户是否已登录
 */
const authCheck = {
  /**
   * 在页面onLoad时检查登录状态
   * @param {Object} page 页面实例
   * @param {Object} options 配置选项
   * @param {Boolean} options.force 是否强制要求登录
   * @param {Function} options.success 登录成功回调
   * @param {Function} options.fail 未登录回调
   */
  checkOnLoad(page, options = {}) {
    const originalOnLoad = page.onLoad;

    // 重写页面的onLoad方法
    page.onLoad = function(query) {
      // 检查登录状态
      const isLoggedIn = userManager.isLoggedIn();

      if (isLoggedIn) {
        // 已登录，执行成功回调
        if (options.success && typeof options.success === 'function') {
          options.success.call(this, userManager.getUserInfo());
        }
      } else if (options.force) {
        // 未登录且要求强制登录，跳转到登录页
        wx.navigateTo({
          url: '/pages/login/login'
        });

        // 执行失败回调
        if (options.fail && typeof options.fail === 'function') {
          options.fail.call(this);
        }

        return; // 阻止原始onLoad执行
      } else if (options.fail && typeof options.fail === 'function') {
        // 未登录但不强制，执行失败回调
        options.fail.call(this);
      }

      // 调用原始的onLoad方法
      if (originalOnLoad && typeof originalOnLoad === 'function') {
        originalOnLoad.call(this, query);
      }
    };

    return page;
  },

  /**
   * 在页面onShow时检查登录状态
   * @param {Object} page 页面实例
   * @param {Object} options 配置选项
   */
  checkOnShow(page, options = {}) {
    const originalOnShow = page.onShow;

    // 重写页面的onShow方法
    page.onShow = function() {
      // 检查登录状态
      const isLoggedIn = userManager.isLoggedIn();

      if (isLoggedIn) {
        // 已登录，执行成功回调
        if (options.success && typeof options.success === 'function') {
          options.success.call(this, userManager.getUserInfo());
        }
      } else if (options.force) {
        // 未登录且要求强制登录，跳转到登录页
        wx.navigateTo({
          url: '/pages/login/login'
        });

        // 执行失败回调
        if (options.fail && typeof options.fail === 'function') {
          options.fail.call(this);
        }

        return; // 阻止原始onShow执行
      } else if (options.fail && typeof options.fail === 'function') {
        // 未登录但不强制，执行失败回调
        options.fail.call(this);
      }

      // 调用原始的onShow方法
      if (originalOnShow && typeof originalOnShow === 'function') {
        originalOnShow.call(this);
      }
    };

    return page;
  }
};

module.exports = authCheck;
