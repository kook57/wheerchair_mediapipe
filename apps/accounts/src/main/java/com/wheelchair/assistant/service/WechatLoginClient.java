package com.wheelchair.assistant.service;

import com.fasterxml.jackson.databind.JsonNode;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.boot.web.client.RestTemplateBuilder;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Component;
import org.springframework.web.client.RestClientException;
import org.springframework.web.client.RestTemplate;
import org.springframework.web.server.ResponseStatusException;
import org.springframework.web.util.UriComponentsBuilder;

import java.net.URI;
import java.time.Duration;

/** Verify a one-time mini-program login code with the configured WeChat application. */
@Component
public class WechatLoginClient {
    private final String appId;
    private final String appSecret;
    private final RestTemplate http;

    public WechatLoginClient(RestTemplateBuilder builder,
                             @Value("${wechat.app-id}") String appId,
                             @Value("${wechat.app-secret}") String appSecret) {
        this.appId = appId;
        this.appSecret = appSecret;
        this.http = builder.setConnectTimeout(Duration.ofSeconds(3)).setReadTimeout(Duration.ofSeconds(4)).build();
    }

    public String getAppId() {
        return appId;
    }

    public String exchangeCode(String code) {
        if (appId.isEmpty() || appSecret.isEmpty()) {
            throw new ResponseStatusException(HttpStatus.SERVICE_UNAVAILABLE, "微信登录未配置");
        }
        if (code == null || !code.matches("[a-zA-Z0-9_-]{1,128}")) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "微信登录凭证无效");
        }
        URI url = UriComponentsBuilder.fromHttpUrl("https://api.weixin.qq.com/sns/jscode2session")
                .queryParam("appid", appId)
                .queryParam("secret", appSecret)
                .queryParam("js_code", code)
                .queryParam("grant_type", "authorization_code")
                .build().encode().toUri();
        JsonNode reply;
        try {
            reply = http.getForObject(url, JsonNode.class);
        } catch (RestClientException error) {
            // The request URL contains the application secret.
            throw new ResponseStatusException(HttpStatus.BAD_GATEWAY, "微信登录服务暂不可用");
        }
        String openId = reply == null ? "" : reply.path("openid").asText("");
        if (reply == null || reply.path("errcode").asInt(0) != 0 || !openId.matches("[a-zA-Z0-9_-]{1,128}")) {
            throw new ResponseStatusException(HttpStatus.UNAUTHORIZED, "微信登录验证失败");
        }
        return openId;
    }
}
