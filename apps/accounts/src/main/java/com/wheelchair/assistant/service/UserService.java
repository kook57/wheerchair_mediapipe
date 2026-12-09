package com.wheelchair.assistant.service;

import com.wheelchair.assistant.dto.AuthResponse;
import com.wheelchair.assistant.dto.LoginRequest;
import com.wheelchair.assistant.dto.RegisterRequest;

import java.util.Map;

public interface UserService {
    AuthResponse register(RegisterRequest request);
    AuthResponse login(LoginRequest request);
    AuthResponse loginWechat(String appId, String openId);

    AuthResponse openDemo();
    AuthResponse.UserDto getUserInfo(String username);
    AuthResponse.UserDto updateAvatar(String username, String avatarUrl);
    AuthResponse.UserDto updateUserInfo(String username, Map<String, Object> userInfo);
}
