package com.wheelchair.assistant.dto;

import lombok.AllArgsConstructor;
import lombok.Data;
import lombok.NoArgsConstructor;

@Data
@NoArgsConstructor
@AllArgsConstructor
public class RegisterRequest {

    private String username;
    private String password;
    private String nickname;
    private String phone;
    private String emergencyContact;
    private String emergencyPhone;
    private String avatarUrl;
}
