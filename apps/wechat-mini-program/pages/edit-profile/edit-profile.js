// pages/edit-profile/edit-profile.js
const app = getApp()
const userManager = require('../../utils/userManager')
const api = require('../../utils/api')

Page({
  data: {
    userInfo: null,
    formData: {
      nickname: '',
      phone: '',
      email: '',
      gender: '未设置',
      age: '',
      address: ''
    },
    isSubmitting: false,
    formError: {
      nickname: '',
      phone: '',
      email: ''
    },
    genderOptions: ['未设置', '男', '女'],
    showGenderPicker: false,
    tempAvatarUrl: '', // 临时头像预览URL
    isUploadingAvatar: false // 头像上传状态
  },

  onLoad() {
    this.loadUserInfo()
  },

  loadUserInfo() {
    const userInfo = userManager.getUserInfo()
    if (userInfo) {
      // 填充表单数据
      this.setData({
        userInfo: userInfo,
        'formData.nickname': userInfo.nickname || '',
        'formData.phone': userInfo.phone || '',
        'formData.email': userInfo.email || '',
        'formData.gender': userInfo.gender || '未设置',
        'formData.age': userInfo.age || '',
        'formData.address': userInfo.address || ''
      })
    } else {
      wx.showToast({
        title: '请先登录',
        icon: 'none',
        success: () => {
          setTimeout(() => {
            wx.navigateBack()
          }, 1500)
        }
      })
    }
  },

  validateForm() {
    let isValid = true
    const errors = {
      nickname: '',
      phone: '',
      email: ''
    }

    // 验证昵称
    if (!this.data.formData.nickname) {
      errors.nickname = '昵称不能为空'
      isValid = false
    }

    // 验证手机号
    if (this.data.formData.phone) {
      if (!/^1\d{10}$/.test(this.data.formData.phone)) {
        errors.phone = '请输入正确的手机号'
        isValid = false
      }
    }

    // 验证邮箱
    if (this.data.formData.email) {
      if (!/^[a-zA-Z0-9._-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,6}$/.test(this.data.formData.email)) {
        errors.email = '请输入正确的邮箱格式'
        isValid = false
      }
    }

    this.setData({ formError: errors })
    return isValid
  },

  handleFormSubmit() {
    if (!this.validateForm()) {
      wx.showToast({
        title: '请修正表单错误',
        icon: 'none'
      })
      return
    }

    this.setData({ isSubmitting: true })

    // 更新用户信息
    api.updateUserInfo(this.data.formData)
      .then(res => {
        if (res.code === 0) {
          userManager.saveUserInfo(res.data, wx.getStorageSync('token'));

          wx.showToast({
            title: '更新成功',
            icon: 'success'
          })

          setTimeout(() => {
            wx.navigateBack()
          }, 1500)
        } else {
          throw new Error(res.message || '更新失败')
        }
      })
      .catch(err => {
        wx.showToast({
          title: err.message || '更新失败，请重试',
          icon: 'none'
        })
      })
      .finally(() => {
        this.setData({ isSubmitting: false })
      })
  },

  handleInputChange(e) {
    const { field } = e.currentTarget.dataset
    this.setData({
      [`formData.${field}`]: e.detail.value,
      [`formError.${field}`]: '' // 清除对应的错误信息
    })
  },

  handleAvatarUpload() {
    wx.showActionSheet({
      itemList: ['从相册选择', '拍照'],
      success: (res) => {
        const sourceType = res.tapIndex === 0 ? ['album'] : ['camera'];

        wx.chooseImage({
          count: 1,
          sizeType: ['compressed'],
          sourceType: sourceType,
          success: res => {
            const tempFilePath = res.tempFilePaths[0];

            // 先预览图片
            this.setData({
              tempAvatarUrl: tempFilePath,
              isUploadingAvatar: false
            });

            // 显示确认对话框
            wx.showModal({
              title: '更新头像',
              content: '确定使用这张照片作为头像吗？',
              confirmText: '确定',
              cancelText: '取消',
              success: (res) => {
                if (res.confirm) {
                  this.uploadAvatar(tempFilePath);
                } else {
                  this.setData({
                    tempAvatarUrl: ''
                  });
                }
              }
            });
          }
        });
      }
    });
  },

  async uploadAvatar(tempFilePath) {
    this.setData({ isUploadingAvatar: true });
    try {
      const savedFilePath = await new Promise((resolve, reject) => wx.getFileSystemManager().saveFile({
        tempFilePath, success: res => resolve(res.savedFilePath), fail: reject
      }));
      const res = await api.updateAvatar(savedFilePath);
      if (res.code !== 0) throw new Error(res.message || '头像保存失败');
      userManager.saveUserInfo(res.data, wx.getStorageSync('token'));
      this.setData({ userInfo: res.data, tempAvatarUrl: '' });
      wx.showToast({ title: '头像已保存在本机' });
    } catch (err) {
      wx.showToast({ title: err.message || '头像保存失败', icon: 'none' });
    } finally {
      this.setData({ isUploadingAvatar: false });
    }
  },
  showGenderPicker() {
    this.setData({
      showGenderPicker: true
    })
  },

  // 隐藏性别选择器
  hideGenderPicker() {
    this.setData({
      showGenderPicker: false
    })
  },

  // 选择性别
  selectGender(e) {
    const index = e.detail.value
    this.setData({
      'formData.gender': this.data.genderOptions[index],
      showGenderPicker: false
    })
  }
})
