package com.wheelchair.assistant.dto;

import com.wheelchair.assistant.entity.User;
import lombok.AllArgsConstructor;
import lombok.Builder;
import lombok.Data;
import lombok.NoArgsConstructor;

@Data
@Builder
@NoArgsConstructor
@AllArgsConstructor
public class AuthResponse {

    private String token;
    private UserDto userInfo;

    @Data
    @Builder
    @NoArgsConstructor
    @AllArgsConstructor
    public static class UserDto {
        private Long id;
        private String username;
        private String nickname;
        private String phone;
        private String emergencyContact;
        private String emergencyPhone;
        private String role;
        private String avatar;
        private String email;
        private String gender;
        private String age;
        private String address;

        public static UserDto fromUser(User user) {
            return UserDto.builder()
                    .id(user.getId())
                    .username(user.getUsername())
                    .nickname(user.getNickname())
                    .phone(user.getPhone())
                    .emergencyContact(user.getEmergencyContact())
                    .emergencyPhone(user.getEmergencyPhone())
                    .role(user.getRole().name())
                    .avatar(user.getAvatar())
                    .email(user.getEmail())
                    .gender(user.getGender())
                    .age(user.getAge())
                    .address(user.getAddress())
                    .build();
        }
    }
}
