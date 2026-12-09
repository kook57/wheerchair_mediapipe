const previewMap = require('../../utils/mapService');
// pages/emergency/emergency.js
const app = getApp()

Page({
  /**
   * 页面的初始数据
   */
  data: {
    contacts: [], // 初始为空数组，从用户信息中获取
    location: {
      latitude: 0,
      longitude: 0,
      address: '获取中...'
    },
    isLoading: false,
    showLocationModal: false,
    showContactModal: false,
    editingContact: null,
    editingIndex: -1,
    isEditMode: false,
    userInfo: null,
    callLoading: false,
    emergencyLoading: false,
    sendingLocationIndex: -1,
    activeCall: false
  },

  /**
   * 生命周期函数--监听页面加载
   */
  onLoad(options) {
    // 如果从其他页面传递了位置信息
    if (options.latitude && options.longitude) {
      this.setData({
        'location.latitude': parseFloat(options.latitude),
        'location.longitude': parseFloat(options.longitude),
        'location.address': options.address || '位置信息已获取'
      });
    } else {
      this.getLocation();
    }

    // 获取用户信息以及关联的紧急联系人
    this.getUserInfo();
  },

  /**
   * 生命周期函数--监听页面显示
   */
  onShow() {
    // 每次显示页面时更新位置和用户信息
    this.getLocation();
    this.getUserInfo();
  },

  // 获取用户信息及紧急联系人
  getUserInfo() {
    const userInfo = wx.getStorageSync('userInfo');

    // 初始化默认紧急服务
    let defaultServices = [
      { name: '急救中心', phone: '120', relation: '紧急服务', isService: true },
      { name: '警察', phone: '110', relation: '紧急服务', isService: true },
      { name: '消防', phone: '119', relation: '紧急服务', isService: true }
    ];

    if (userInfo) {
      this.setData({ userInfo });

      // 初始化联系人列表，保留原有联系人中非服务类型的
      let contacts = this.data.contacts.filter(c => !c.isService) || [];

      // 添加默认服务
      contacts = [...contacts, ...defaultServices];

      // 检查用户是否有紧急联系人信息
      if (userInfo.emergencyContact && userInfo.emergencyPhone) {
        // 检查是否已经存在该联系人
        const existingContactIndex = contacts.findIndex(c =>
          c.phone === userInfo.emergencyPhone && c.name === userInfo.emergencyContact);

        if (existingContactIndex === -1) {
          // 不存在，添加到列表最前面
          contacts.unshift({
            name: userInfo.emergencyContact,
            phone: userInfo.emergencyPhone,
            relation: '主要紧急联系人',
            isPrimary: true
          });
        }
      }

      // 保存到本地存储以便下次使用
      wx.setStorageSync('emergencyContacts', contacts);
      this.setData({ contacts });

    } else {
      // 未登录状态，尝试从本地存储加载
      const savedContacts = wx.getStorageSync('emergencyContacts');

      if (savedContacts && savedContacts.length > 0) {
        // 确保有服务类型的联系人
        let hasServices = savedContacts.some(c => c.isService);

        if (!hasServices) {
          // 添加默认服务
          this.setData({
            contacts: [...savedContacts, ...defaultServices]
          });
        } else {
          this.setData({ contacts: savedContacts });
        }
      } else {
        // 没有保存的联系人，显示默认紧急服务
        this.setData({ contacts: defaultServices });
      }
    }
  },

  // 获取当前位置
  getLocation() {
    wx.showLoading({
      title: '获取位置中',
    });

    // 尝试获取真实位置
    previewMap.getCurrentLocation({
      type: 'gcj02',
      success: (res) => {
        const { latitude, longitude } = res;

        this.setData({
          'location.latitude': latitude,
          'location.longitude': longitude
        });

        // 获取地址信息
        this.getAddressByLocation(latitude, longitude);

        wx.hideLoading();
      },
      fail: () => {
        this.setData({
          location: { latitude: null, longitude: null, address: '未取得手机位置' }
        });

        wx.hideLoading();

        wx.showToast({
          title: '获取手机位置失败',
          icon: 'none',
          duration: 2000
        });
      }
    });
  },

  // 根据经纬度获取地址
  getAddressByLocation(latitude, longitude) {
    this.setData({ 'location.address': latitude.toFixed(5) + ', ' + longitude.toFixed(5) });
    previewMap.getAddressByLocation({
      latitude, longitude,
      success: ({ address }) => {
        if (latitude === this.data.location.latitude && longitude === this.data.location.longitude) {
          this.setData({ 'location.address': address });
        }
      }
    });
  },

  // 一键呼叫紧急联系人
  callEmergencyContact(event) {
    const contact = this.data.contacts[Number(event.currentTarget.dataset.index)];
    const phoneNumber = String(contact?.phone || '').replace(/[\s-]/g, '');
    if (!/^\+?\d{3,18}$/.test(phoneNumber)) {
      wx.showToast({ title: '请先填写有效的联系电话', icon: 'none' });
      return;
    }
    wx.makePhoneCall({ phoneNumber, fail: error => {
      if (!(error.errMsg || '').includes('cancel')) {
        wx.showToast({ title: '无法打开拨号', icon: 'none' });
      }
    } });
  },
  sendLocationInfo() {
    wx.showToast({ title: '演示模式，未发送位置', icon: 'none' });
  },
  emergencyHelp() {
    wx.showModal({ title: '求助演示', content: '本次预览没有拨号或发出求助消息。', showCancel: false });
  },
  viewLocationDetail() {
    this.setData({
      showLocationModal: true
    });
  },

  // 关闭位置详情弹窗
  closeLocationModal() {
    this.setData({
      showLocationModal: false
    });
  },

  // 刷新位置信息
  refreshLocation() {
    this.getLocation();
  },

  // 切换编辑模式
  toggleEditMode() {
    this.setData({
      isEditMode: !this.data.isEditMode
    });
  },

  // 添加紧急联系人
  addEmergencyContact() {
    this.setData({
      editingContact: {
        name: '',
        phone: '',
        relation: ''
      },
      editingIndex: -1,
      showContactModal: true
    });
  },

  // 编辑紧急联系人
  editEmergencyContact(e) {
    const index = e.currentTarget.dataset.index;
    const contact = this.data.contacts[index];

    // 检查是否是默认服务或主要联系人
    if (contact.isService || contact.isPrimary) {
      wx.showToast({
        title: '无法编辑此联系人',
        icon: 'none',
        duration: 2000
      });
      return;
    }

    this.setData({
      editingContact: JSON.parse(JSON.stringify(contact)),
      editingIndex: index,
      showContactModal: true
    });
  },

  // 删除紧急联系人
  deleteEmergencyContact(e) {
    const index = e.currentTarget.dataset.index;
    const contact = this.data.contacts[index];

    // 检查是否是默认服务或主要联系人
    if (contact.isService || contact.isPrimary) {
      wx.showToast({
        title: '无法删除此联系人',
        icon: 'none',
        duration: 2000
      });
      return;
    }

    wx.showModal({
      title: '删除联系人',
      content: `确定要删除 ${contact.name} 的联系信息吗？`,
      success: (res) => {
        if (res.confirm) {
          const contacts = [...this.data.contacts];
          contacts.splice(index, 1);

          this.setData({
            contacts: contacts
          });

          // 保存到本地存储
          this.saveContactsToStorage(contacts);

          wx.showToast({
            title: '删除成功',
            icon: 'success',
            duration: 1500
          });
        }
      }
    });
  },

  // 关闭联系人编辑弹窗
  closeContactModal() {
    this.setData({
      showContactModal: false
    });
  },

  // 输入联系人姓名
  inputContactName(e) {
    this.setData({
      'editingContact.name': e.detail.value
    });
  },

  // 输入联系人电话
  inputContactPhone(e) {
    this.setData({
      'editingContact.phone': e.detail.value
    });
  },

  // 输入联系人关系
  inputContactRelation(e) {
    this.setData({
      'editingContact.relation': e.detail.value
    });
  },

  // 保存联系人
  saveContact() {
    const { editingContact, editingIndex } = this.data;

    if (!editingContact.name.trim()) {
      wx.showToast({
        title: '请输入联系人姓名',
        icon: 'none',
        duration: 1500
      });
      return;
    }

    if (!editingContact.phone.trim()) {
      wx.showToast({
        title: '请输入联系人电话',
        icon: 'none',
        duration: 1500
      });
      return;
    }

    // 简单的手机号验证
    if (!/^1\d{10}$/.test(editingContact.phone) && !/^\d{3,8}$/.test(editingContact.phone)) {
      wx.showToast({
        title: '请输入有效的电话号码',
        icon: 'none',
        duration: 1500
      });
      return;
    }

    const contacts = [...this.data.contacts];

    if (editingIndex === -1) {
      // 添加新联系人
      contacts.push({
        ...editingContact,
        isPrimary: false,
        isService: false
      });
    } else {
      // 更新现有联系人
      contacts[editingIndex] = {
        ...editingContact,
        isPrimary: contacts[editingIndex].isPrimary || false,
        isService: contacts[editingIndex].isService || false
      };
    }

    this.setData({
      contacts: contacts,
      showContactModal: false
    });

    // 保存到本地存储
    this.saveContactsToStorage(contacts);

    wx.showToast({
      title: editingIndex === -1 ? '添加成功' : '更新成功',
      icon: 'success',
      duration: 1500
    });
  },

  // 保存联系人到存储和全局状态
  saveContactsToStorage(contacts) {
    wx.setStorageSync('emergencyContacts', contacts);
  },

  /**
   * 用户点击右上角分享
   */
  onShareAppMessage() {
    return {
      title: '紧急求助',
      path: '/pages/emergency/emergency'
    };
  }
})
