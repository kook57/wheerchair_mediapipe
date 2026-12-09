package com.wheelchair.assistant.service.impl;

import com.wheelchair.assistant.dto.AuthResponse;
import com.wheelchair.assistant.dto.LoginRequest;
import com.wheelchair.assistant.dto.RegisterRequest;
import com.wheelchair.assistant.entity.User;
import com.wheelchair.assistant.entity.UserPreference;
import com.wheelchair.assistant.entity.UserRole;
import com.wheelchair.assistant.repository.UserRepository;
import com.wheelchair.assistant.security.JwtTokenProvider;
import com.wheelchair.assistant.service.UserService;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.http.HttpStatus;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.server.ResponseStatusException;

import java.nio.charset.StandardCharsets;
import java.util.Date;
import java.util.Locale;
import java.util.Map;
import java.util.UUID;
import java.util.function.Consumer;

@Service
public class UserServiceImpl implements UserService {
    private static final String DEMO_USERNAME = "__preview_demo__";
    private static final String WECHAT_USERNAME_PREFIX = "wx_user_";

    private final UserRepository userRepository;
    private final PasswordEncoder passwordEncoder;
    private final JwtTokenProvider jwtTokenProvider;

    public UserServiceImpl(UserRepository userRepository, PasswordEncoder passwordEncoder,
                           JwtTokenProvider jwtTokenProvider) {
        this.userRepository = userRepository;
        this.passwordEncoder = passwordEncoder;
        this.jwtTokenProvider = jwtTokenProvider;
    }

    @Override
    @Transactional
    public AuthResponse register(RegisterRequest request) {
        String username = field(request.getUsername(), 64, "用户名");
        String nickname = field(request.getNickname(), 80, "昵称");
        String password = request.getPassword();
        if (username.length() < 4 || nickname.isEmpty() || password == null || password.length() < 6
                || password.getBytes(StandardCharsets.UTF_8).length > 72) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "请输入有效的用户名、昵称和密码");
        }
        String lowercaseUsername = username.toLowerCase(Locale.ROOT);
        if (DEMO_USERNAME.equals(lowercaseUsername) || lowercaseUsername.startsWith(WECHAT_USERNAME_PREFIX)) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "此用户名为系统保留");
        }
        if (userRepository.existsByUsername(username)) {
            throw new ResponseStatusException(HttpStatus.CONFLICT, "用户名已存在");
        }

        User user = newUser(username, nickname, password);
        user.setPhone(field(request.getPhone(), 255, "手机号"));
        user.setEmergencyContact(field(request.getEmergencyContact(), 255, "紧急联系人"));
        user.setEmergencyPhone(field(request.getEmergencyPhone(), 255, "紧急联系电话"));
        user.setAvatar(field(request.getAvatarUrl(), 512, "头像"));
        try {
            userRepository.saveAndFlush(user);
        } catch (DataIntegrityViolationException duplicate) {
            throw new ResponseStatusException(HttpStatus.CONFLICT, "用户名已存在", duplicate);
        }
        return authenticated(user);
    }

    @Override
    @Transactional
    public AuthResponse login(LoginRequest request) {
        String username = field(request.getUsername(), 64, "用户名");
        User user = findAccount(username);
        if (request.getPassword() == null || request.getPassword().getBytes(StandardCharsets.UTF_8).length > 72
                || !passwordEncoder.matches(request.getPassword(), user.getPassword())) {
            throw new ResponseStatusException(HttpStatus.UNAUTHORIZED, "用户名或密码错误");
        }
        user.setLastLoginTime(new Date());
        return authenticated(user);
    }

    @Override
    @Transactional
    public AuthResponse loginWechat(String appId, String openId) {
        String accountId = UUID.nameUUIDFromBytes((appId + ":" + openId).getBytes(StandardCharsets.UTF_8)).toString();
        String username = WECHAT_USERNAME_PREFIX + accountId;
        User user = userRepository.findByUsername(username).orElse(null);
        if (user == null) {
            user = newUser(username, "微信用户", UUID.randomUUID().toString());
            user.setOpenId(openId);
            try {
                userRepository.saveAndFlush(user);
            } catch (DataIntegrityViolationException duplicate) {
                throw new ResponseStatusException(HttpStatus.CONFLICT, "请重新发起微信登录");
            }
        }
        user.setLastLoginTime(new Date());
        return authenticated(user);
    }

    @Override
    @Transactional
    public AuthResponse openDemo() {
        User user = userRepository.findByUsername(DEMO_USERNAME).orElseGet(() ->
                userRepository.save(newUser(DEMO_USERNAME, "本地演示", UUID.randomUUID().toString())));
        user.setLastLoginTime(new Date());
        return authenticated(user);
    }

    @Override
    @Transactional(readOnly = true)
    public AuthResponse.UserDto getUserInfo(String username) {
        return AuthResponse.UserDto.fromUser(findAccount(username));
    }

    @Override
    @Transactional
    public AuthResponse.UserDto updateAvatar(String username, String avatarUrl) {
        User user = findAccount(username);
        String avatar = field(avatarUrl, 512, "头像");
        if (avatar.isEmpty()) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "头像不能为空");
        }
        user.setAvatar(avatar);
        return AuthResponse.UserDto.fromUser(user);
    }

    @Override
    @Transactional
    public AuthResponse.UserDto updateUserInfo(String username, Map<String, Object> userInfo) {
        User user = findAccount(username);
        setField(userInfo, "nickname", 512, value -> {
            if (value.isEmpty()) {
                throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "昵称不能为空");
            }
            user.setNickname(value);
        });
        setField(userInfo, "phone", 255, user::setPhone);
        setField(userInfo, "email", 255, user::setEmail);
        setField(userInfo, "gender", 255, user::setGender);
        setField(userInfo, "age", 255, user::setAge);
        setField(userInfo, "address", 512, user::setAddress);
        setField(userInfo, "emergencyContact", 255, user::setEmergencyContact);
        setField(userInfo, "emergencyPhone", 255, user::setEmergencyPhone);
        return AuthResponse.UserDto.fromUser(user);
    }

    private User findAccount(String username) {
        return userRepository.findByUsername(username)
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.UNAUTHORIZED, "用户或登录信息无效"));
    }

    private User newUser(String username, String nickname, String password) {
        User user = new User();
        user.setUsername(username);
        user.setNickname(nickname);
        user.setPassword(passwordEncoder.encode(password));
        user.setRole(UserRole.USER);
        user.setCreatedTime(new Date());
        user.setLastLoginTime(new Date());

        UserPreference preference = new UserPreference();
        preference.setUser(user);
        user.setPreference(preference);
        return user;
    }

    private AuthResponse authenticated(User user) {
        return AuthResponse.builder()
                .token(jwtTokenProvider.generateToken(user.getUsername()))
                .userInfo(AuthResponse.UserDto.fromUser(user))
                .build();
    }

    private static String field(String value, int maxLength, String name) {
        String cleaned = value == null ? "" : value.trim();
        if (cleaned.length() > maxLength) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, name + "过长");
        }
        return cleaned;
    }

    private static void setField(Map<String, Object> updates, String key, int maxLength, Consumer<String> setter) {
        Object value = updates.get(key);
        if (value instanceof String) {
            setter.accept(field((String) value, maxLength, key));
        }
    }
}
