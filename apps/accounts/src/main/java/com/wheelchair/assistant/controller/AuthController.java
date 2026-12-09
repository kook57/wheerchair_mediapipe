package com.wheelchair.assistant.controller;

import com.wheelchair.assistant.dto.LoginRequest;
import com.wheelchair.assistant.dto.RegisterRequest;
import com.wheelchair.assistant.dto.AuthResponse;
import com.wheelchair.assistant.service.UserService;
import com.wheelchair.assistant.service.WechatLoginClient;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.server.ResponseStatusException;

import java.util.Map;

@RestController
@RequestMapping("/auth")
public class AuthController {

    private final UserService userService;
    private final WechatLoginClient wechat;

    @Value("${preview.demo-enabled:false}")
    private boolean demoEnabled;

    @Autowired
    public AuthController(UserService userService, WechatLoginClient wechat) {
        this.userService = userService;
        this.wechat = wechat;
    }

    @PostMapping("/register")
    public ResponseEntity<AuthResponse> register(@RequestBody RegisterRequest registerRequest) {
        return ResponseEntity.ok(userService.register(registerRequest));
    }

    @PostMapping("/login")
    public ResponseEntity<AuthResponse> login(@RequestBody LoginRequest loginRequest) {
        return ResponseEntity.ok(userService.login(loginRequest));
    }

    @PostMapping("/demo")
    public synchronized ResponseEntity<AuthResponse> openDemo() {
        if (!demoEnabled) {
            throw new ResponseStatusException(HttpStatus.NOT_FOUND);
        }
        return ResponseEntity.ok(userService.openDemo());
    }

    @PostMapping("/wechat-login")
    public ResponseEntity<AuthResponse> wechatLogin(@RequestBody Map<String, String> request) {
        String openId = wechat.exchangeCode(request.get("code"));
        return ResponseEntity.ok(userService.loginWechat(wechat.getAppId(), openId));
    }
}
