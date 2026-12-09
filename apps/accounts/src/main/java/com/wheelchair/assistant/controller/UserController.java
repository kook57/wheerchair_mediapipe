package com.wheelchair.assistant.controller;

import com.wheelchair.assistant.dto.AuthResponse;
import com.wheelchair.assistant.service.UserService;
import org.springframework.security.core.Authentication;
import org.springframework.web.bind.annotation.*;

import java.util.Map;

@RestController
@RequestMapping({"/user", "/api/user"})
public class UserController {
    private final UserService userService;

    public UserController(UserService userService) {
        this.userService = userService;
    }

    @GetMapping("/info")
    public AuthResponse.UserDto getUserInfo(Authentication authentication) {
        return userService.getUserInfo(authentication.getName());
    }

    @PostMapping("/update-avatar")
    public AuthResponse.UserDto updateAvatar(
            Authentication authentication, @RequestBody Map<String, String> avatarData) {
        return userService.updateAvatar(authentication.getName(), avatarData.get("avatarUrl"));
    }

    @PostMapping("/update")
    public AuthResponse.UserDto updateUserInfo(
            Authentication authentication, @RequestBody Map<String, Object> userInfo) {
        return userService.updateUserInfo(authentication.getName(), userInfo);
    }
}
