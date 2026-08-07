use std::str::FromStr;

use chrono::{DateTime, Utc};
use chrono_tz::Tz;
use cron::Schedule;

use crate::{FlowError, Result};

pub fn next_cron_occurrence(
    expression: &str,
    timezone: &str,
    after: DateTime<Utc>,
) -> Result<DateTime<Utc>> {
    let expression = normalize_cron_expression(expression)?;
    let schedule = Schedule::from_str(&expression)
        .map_err(|error| FlowError::Validation(format!("Cron 表达式无效: {error}")))?;
    let timezone = Tz::from_str(timezone.trim())
        .map_err(|_| FlowError::Validation(format!("时区无效: {timezone}")))?;
    schedule
        .after(&after.with_timezone(&timezone))
        .next()
        .map(|next| next.with_timezone(&Utc))
        .ok_or_else(|| FlowError::Validation("Cron 表达式没有下一次运行时间".to_string()))
}

fn normalize_cron_expression(expression: &str) -> Result<String> {
    let fields = expression.split_whitespace().collect::<Vec<_>>();
    match fields.len() {
        5 => Ok(format!("0 {}", fields.join(" "))),
        6 | 7 => Ok(fields.join(" ")),
        _ => Err(FlowError::Validation(
            "Cron 表达式需要 5、6 或 7 个字段".to_string(),
        )),
    }
}

#[cfg(test)]
mod tests {
    use chrono::{TimeZone, Timelike};

    use super::*;

    #[test]
    fn supports_common_five_field_cron_with_timezone() {
        let after = Utc.with_ymd_and_hms(2026, 8, 3, 9, 59, 0).unwrap();
        let next = next_cron_occurrence("0 18 * * *", "Asia/Shanghai", after).unwrap();

        assert_eq!(next.hour(), 10);
        assert_eq!(next.minute(), 0);
    }
}
