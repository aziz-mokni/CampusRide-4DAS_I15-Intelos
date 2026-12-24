package com.campusride.trip.trace;

import org.junit.jupiter.api.Test;
import org.slf4j.MDC;
import org.springframework.mock.web.MockHttpServletRequest;
import org.springframework.mock.web.MockHttpServletResponse;

import static org.junit.jupiter.api.Assertions.*;

class CallTraceFilterTest {

    private String traceSeenFor(String header) throws Exception {
        MockHttpServletRequest request = new MockHttpServletRequest("GET", "/api/v1/trips");
        request.addHeader(CallTraceFilter.HEADER, header);
        String[] seen = new String[1];
        new CallTraceFilter().doFilter(request, new MockHttpServletResponse(),
                (req, res) -> seen[0] = MDC.get(CallTraceFilter.KEY));
        assertNull(MDC.get(CallTraceFilter.KEY)); // rien ne fuit vers la requete suivante du meme thread
        return seen[0];
    }

    @Test
    void keepsFrontendIdButReplacesAnythingThatCouldForgeALogLine() throws Exception {
        assertEquals("3fa9c1d2", traceSeenFor("3fa9c1d2"));
        assertTrue(traceSeenFor("x\n[ASYNC] faux").matches("[0-9a-f]{8}"));
    }
}
