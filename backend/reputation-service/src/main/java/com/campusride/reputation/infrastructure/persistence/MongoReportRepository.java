package com.campusride.reputation.infrastructure.persistence;

import com.campusride.reputation.application.port.ReportRepository;
import com.campusride.reputation.domain.model.Report;
import org.springframework.data.repository.Repository;

interface MongoReportRepository extends Repository<Report, String>, ReportRepository {
}
