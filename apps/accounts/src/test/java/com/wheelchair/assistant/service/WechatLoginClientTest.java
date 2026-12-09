package com.wheelchair.assistant.service;

import org.junit.jupiter.api.Test;
import org.springframework.boot.web.client.RestTemplateBuilder;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.test.web.client.MockRestServiceServer;
import org.springframework.web.server.ResponseStatusException;

import java.util.concurrent.atomic.AtomicReference;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.springframework.test.web.client.match.MockRestRequestMatchers.requestTo;
import static org.springframework.test.web.client.response.MockRestResponseCreators.withSuccess;

class WechatLoginClientTest {
    @Test
    void acceptsOnlyTheIdentityReturnedByWechat() {
        AtomicReference<MockRestServiceServer> server = new AtomicReference<>();
        RestTemplateBuilder builder = new RestTemplateBuilder()
                .additionalCustomizers(template -> server.set(MockRestServiceServer.createServer(template)));
        WechatLoginClient client = new WechatLoginClient(builder, "wxFixture", "fixture-secret");
        server.get().expect(requestTo("https://api.weixin.qq.com/sns/jscode2session"
                        + "?appid=wxFixture&secret=fixture-secret&js_code=fixture-code&grant_type=authorization_code"))
                .andRespond(withSuccess("{\"openid\":\"fixture_openid\"}", MediaType.APPLICATION_JSON));

        assertEquals("fixture_openid", client.exchangeCode("fixture-code"));
        server.get().verify();
    }

    @Test
    void rejectsLoginWhenWechatIsUnconfigured() {
        WechatLoginClient client = new WechatLoginClient(new RestTemplateBuilder(), "", "");
        ResponseStatusException error = assertThrows(ResponseStatusException.class,
                () -> client.exchangeCode("fixture-code"));
        assertEquals(HttpStatus.SERVICE_UNAVAILABLE, error.getStatus());
    }
}
