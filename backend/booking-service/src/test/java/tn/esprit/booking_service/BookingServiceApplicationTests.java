package tn.esprit.booking_service;

import org.junit.jupiter.api.Test;
import org.springframework.boot.test.context.SpringBootTest;

// Ni PostgreSQL, ni RabbitMQ, ni Eureka : le test passe sur un poste vierge
@SpringBootTest(properties = {
		"spring.datasource.url=jdbc:h2:mem:testdb;MODE=PostgreSQL",
		"spring.datasource.username=sa",
		"spring.datasource.password=",
		"spring.rabbitmq.listener.simple.auto-startup=false",
		"eureka.client.enabled=false"
})
class BookingServiceApplicationTests {

	@Test
	void contextLoads() {
	}

}
