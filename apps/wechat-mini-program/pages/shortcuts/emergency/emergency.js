// pages/shortcuts/emergency/emergency.js
const app = getApp()

Page({
  /**
   * 页面的初始数据
   */
  data: {
    contacts: [],
    message: '我需要紧急帮助，请尽快联系我！',
    location: null,
    isSending: false
  },

  /**
   * 生命周期函数--监听页面加载
   */
  onLoad(options) {
    this.getLocation();
    this.getEmergencyContacts();
  },

  // 页面显示时刷新位置
  onShow() {
    this.getLocation();
  },

  // 获取位置信息
  getLocation() {
    const mapService = require('../../../utils/mapService');

    mapService.getCurrentLocation({
      success: (res) => {
        this.setData({
          location: {
            latitude: res.latitude,
            longitude: res.longitude,
            accuracy: res.accuracy
          }
        });
      },
      fail: (err) => {
        console.error('获取位置失败', err);
        wx.showToast({
          title: '获取位置失败',
          icon: 'none'
        });
      }
    });
  },

  // 获取紧急联系人列表
  getEmergencyContacts() {
    // 实际项目中应该从服务器获取
    // wx.request({
    //   url: app.globalData.baseUrl + '/api/contacts/emergency',
    //   method: 'GET',
    //   header: {
    //     'Authorization': 'Bearer ' + app.globalData.token
    //   },
    //   success: (res) => {
    //     if (res.statusCode === 200) {
    //       this.setData({
    //         contacts: res.data.map(item => ({
    //           ...item,
    //           selected: item.isDefault
    //         }))
    //       });
    //     }
    //   }
    // });
  },

  // 选择联系人
  selectContact(e) {
    const id = e.currentTarget.dataset.id;
    const contacts = this.data.contacts.map(item => ({
      ...item,
      selected: item.id === id
    }));

    this.setData({ contacts });
  },

  // 输入消息内容
  inputMessage(e) {
    this.setData({
      message: e.detail.value
    });
  },

  // 刷新位置
  refreshLocation() {
    const loadingTimer = setTimeout(() => {
      wx.hideLoading();
    }, 5000); // 添加5秒超时保护

    wx.showLoading({
      title: '更新位置中...',
    });

    this.getLocation();

    setTimeout(() => {
      clearTimeout(loadingTimer); // 清除超时保护
      wx.hideLoading();
      wx.showToast({
        title: '位置已更新',
        icon: 'success'
      });
    }, 1000);
  },

  // 发送紧急求助
  sendEmergency() {
    if (!this.data.location) {
      wx.showToast({
        title: '无法获取位置信息',
        icon: 'none'
      });
      return;
    }

    const selectedContact = this.data.contacts.find(item => item.selected);
    if (!selectedContact) {
      wx.showToast({
        title: '请选择联系人',
        icon: 'none'
      });
      return;
    }

    this.setData({ isSending: true });

    wx.showLoading({
      title: '发送求助中...',
    });

    // 模拟发送过程
    setTimeout(() => {
      wx.hideLoading();

      wx.showModal({
        title: '紧急求助已发送',
        content: `求助信息已发送至${selectedContact.name}，请保持手机畅通`,
        showCancel: false,
        success: () => {
          this.setData({ isSending: false });
          wx.navigateBack();
        }
      });
    }, 2000);

    // 实际项目中应该调用API发送求助
    // wx.request({
    //   url: app.globalData.baseUrl + '/api/emergency/send',
    //   method: 'POST',
    //   data: {
    //     contactId: selectedContact.id,
    //     message: this.data.message,
    //     location: this.data.location
    //   },
    //   header: {
    //     'Authorization': 'Bearer ' + app.globalData.token
    //   },
    //   success: (res) => {
    //     wx.hideLoading();
    //     if (res.statusCode === 200) {
    //       wx.showModal({
    //         title: '紧急求助已发送',
    //         content: `求助信息已发送至${selectedContact.name}，请保持手机畅通`,
    //         showCancel: false,
    //         success: () => {
    //           this.setData({ isSending: false });
    //           wx.navigateBack();
    //         }
    //       });
    //     } else {
    //       this.setData({ isSending: false });
    //       wx.showToast({
    //         title: res.data.message || '发送失败',
    //         icon: 'none'
    //       });
    //     }
    //   },
    //   fail: () => {
    //     this.setData({ isSending: false });
    //     wx.hideLoading();
    //     wx.showToast({
    //       title: '网络错误，请重试',
    //       icon: 'none'
    //     });
    //   }
    // });
  }
})
