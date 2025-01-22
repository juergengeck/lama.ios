import React from 'react';
import { Person, ChevronRight } from '@mui/icons-material';
import './StatisticsCard.css';

interface StatisticsCardProps {
  activityLevel?: string;
  nutritionScore?: string;
  cancerRisk?: string;
  onDetailsClick?: () => void;
}

export const StatisticsCard: React.FC<StatisticsCardProps> = ({
  activityLevel = '--',
  nutritionScore = '--',
  cancerRisk = '--',
  onDetailsClick
}) => {
  return (
    <div className="statistics-section">
      <h2 className="section-title">Statistik</h2>
      <div className="statistics-card">
        <div className="statistics-header">
          <Person className="person-icon" />
        </div>
        <div className="statistics-content">
          <div className="statistic-item">
            <span className="statistic-label">Ihr Aktivitätslevel:</span>
            <span className="statistic-value">{activityLevel}</span>
          </div>
          <div className="statistic-item">
            <span className="statistic-label">Ihr Ernährungsscore:</span>
            <span className="statistic-value">{nutritionScore}</span>
          </div>
          <div className="statistic-item">
            <span className="statistic-label">Ihr Lebenszeit-Krebsrisiko:</span>
            <span className="statistic-value">{cancerRisk}</span>
          </div>
          <button className="details-button" onClick={onDetailsClick}>
            <span>Ausführliche Ergebnisse</span>
            <ChevronRight className="chevron-icon" />
          </button>
        </div>
      </div>
    </div>
  );
};

export default StatisticsCard;