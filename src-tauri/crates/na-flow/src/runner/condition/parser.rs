use serde_json::Value;

use super::{BinaryOperator, Expression};

pub(super) fn parse_expression(condition: &str) -> Result<Expression, String> {
    let source = strip_expression_wrapper(condition)?;
    let mut parser = Parser::new(source)?;
    let expression = parser.parse_or()?;
    if parser.current != Token::End {
        return Err(format!(
            "条件表达式存在多余内容: {}",
            parser.current.label()
        ));
    }
    Ok(expression)
}

fn strip_expression_wrapper(condition: &str) -> Result<&str, String> {
    let condition = condition.trim();
    if condition.is_empty() {
        return Err("条件表达式不能为空".to_string());
    }
    if let Some(rest) = condition.strip_prefix("{%").map(str::trim_start) {
        let Some(inner) = rest.strip_suffix("%}") else {
            return Err("JSONata 表达式缺少闭合 %}".to_string());
        };
        let inner = inner.trim();
        if inner.is_empty() {
            return Err("条件表达式不能为空".to_string());
        }
        Ok(inner)
    } else {
        Ok(condition)
    }
}

#[derive(Debug, Clone, PartialEq)]
enum Token {
    Identifier(String),
    String(String),
    Number(f64),
    Boolean(bool),
    Null,
    LeftParen,
    RightParen,
    Comma,
    Equal,
    NotEqual,
    And,
    Or,
    Not,
    Greater,
    GreaterOrEqual,
    Less,
    LessOrEqual,
    End,
}

impl Token {
    fn label(&self) -> String {
        match self {
            Self::Identifier(value) | Self::String(value) => value.clone(),
            Self::Number(value) => value.to_string(),
            Self::Boolean(value) => value.to_string(),
            Self::Null => "null".to_string(),
            Self::LeftParen => "(".to_string(),
            Self::RightParen => ")".to_string(),
            Self::Comma => ",".to_string(),
            Self::Equal => "==".to_string(),
            Self::NotEqual => "!=".to_string(),
            Self::And => "&&".to_string(),
            Self::Or => "||".to_string(),
            Self::Not => "!".to_string(),
            Self::Greater => ">".to_string(),
            Self::GreaterOrEqual => ">=".to_string(),
            Self::Less => "<".to_string(),
            Self::LessOrEqual => "<=".to_string(),
            Self::End => "表达式末尾".to_string(),
        }
    }
}

struct Lexer {
    chars: Vec<char>,
    position: usize,
}

impl Lexer {
    fn new(source: &str) -> Self {
        Self {
            chars: source.chars().collect(),
            position: 0,
        }
    }

    fn next_token(&mut self) -> Result<Token, String> {
        while self.peek().is_some_and(char::is_whitespace) {
            self.position += 1;
        }
        let Some(current) = self.peek() else {
            return Ok(Token::End);
        };
        if current == '\'' || current == '"' {
            return self.string(current);
        }
        if current.is_ascii_digit()
            || (current == '-' && self.peek_next().is_some_and(|ch| ch.is_ascii_digit()))
        {
            return self.number();
        }
        if current.is_ascii_alphabetic() || matches!(current, '_' | '$') {
            return Ok(self.identifier());
        }

        let token = match (current, self.peek_next()) {
            ('=', Some('=')) => (Token::Equal, 2),
            ('=', _) => (Token::Equal, 1),
            ('!', Some('=')) => (Token::NotEqual, 2),
            ('&', Some('&')) => (Token::And, 2),
            ('|', Some('|')) => (Token::Or, 2),
            ('>', Some('=')) => (Token::GreaterOrEqual, 2),
            ('<', Some('=')) => (Token::LessOrEqual, 2),
            ('!', _) => (Token::Not, 1),
            ('>', _) => (Token::Greater, 1),
            ('<', _) => (Token::Less, 1),
            ('(', _) => (Token::LeftParen, 1),
            (')', _) => (Token::RightParen, 1),
            (',', _) => (Token::Comma, 1),
            _ => return Err(format!("条件表达式包含无效字符: {current}")),
        };
        self.position += token.1;
        Ok(token.0)
    }

    fn identifier(&mut self) -> Token {
        let start = self.position;
        while self
            .peek()
            .is_some_and(|ch| ch.is_ascii_alphanumeric() || matches!(ch, '_' | '-' | '.' | '$'))
        {
            self.position += 1;
        }
        let value = self.chars[start..self.position].iter().collect::<String>();
        match value.to_ascii_lowercase().as_str() {
            "and" => Token::And,
            "or" => Token::Or,
            "not" => Token::Not,
            "true" => Token::Boolean(true),
            "false" => Token::Boolean(false),
            "null" => Token::Null,
            _ => Token::Identifier(value),
        }
    }

    fn number(&mut self) -> Result<Token, String> {
        let start = self.position;
        if self.peek() == Some('-') {
            self.position += 1;
        }
        while self
            .peek()
            .is_some_and(|ch| ch.is_ascii_digit() || ch == '.')
        {
            self.position += 1;
        }
        let source = self.chars[start..self.position].iter().collect::<String>();
        source
            .parse::<f64>()
            .map(Token::Number)
            .map_err(|_| format!("条件表达式中的数字无效: {source}"))
    }

    fn string(&mut self, quote: char) -> Result<Token, String> {
        self.position += 1;
        let mut value = String::new();
        while let Some(current) = self.peek() {
            self.position += 1;
            if current == quote {
                if quote == '\'' && self.peek() == Some('\'') {
                    value.push('\'');
                    self.position += 1;
                    continue;
                }
                return Ok(Token::String(value));
            }
            if current == '\\' && quote == '"' {
                let Some(escaped) = self.peek() else {
                    return Err("条件字符串缺少闭合引号".to_string());
                };
                self.position += 1;
                value.push(match escaped {
                    'n' => '\n',
                    'r' => '\r',
                    't' => '\t',
                    other => other,
                });
            } else {
                value.push(current);
            }
        }
        Err("条件字符串缺少闭合引号".to_string())
    }

    fn peek(&self) -> Option<char> {
        self.chars.get(self.position).copied()
    }

    fn peek_next(&self) -> Option<char> {
        self.chars.get(self.position + 1).copied()
    }
}

struct Parser {
    lexer: Lexer,
    current: Token,
}

impl Parser {
    fn new(source: &str) -> Result<Self, String> {
        let mut lexer = Lexer::new(source);
        let current = lexer.next_token()?;
        Ok(Self { lexer, current })
    }

    fn advance(&mut self) -> Result<Token, String> {
        let previous = std::mem::replace(&mut self.current, Token::End);
        self.current = self.lexer.next_token()?;
        Ok(previous)
    }

    fn parse_or(&mut self) -> Result<Expression, String> {
        let mut expression = self.parse_and()?;
        while self.current == Token::Or {
            self.advance()?;
            expression = Expression::Binary {
                operator: BinaryOperator::Or,
                left: Box::new(expression),
                right: Box::new(self.parse_and()?),
            };
        }
        Ok(expression)
    }

    fn parse_and(&mut self) -> Result<Expression, String> {
        let mut expression = self.parse_comparison()?;
        while self.current == Token::And {
            self.advance()?;
            expression = Expression::Binary {
                operator: BinaryOperator::And,
                left: Box::new(expression),
                right: Box::new(self.parse_comparison()?),
            };
        }
        Ok(expression)
    }

    fn parse_comparison(&mut self) -> Result<Expression, String> {
        let mut expression = self.parse_unary()?;
        let operator = match self.current {
            Token::Equal => Some(BinaryOperator::Equal),
            Token::NotEqual => Some(BinaryOperator::NotEqual),
            Token::Greater => Some(BinaryOperator::Greater),
            Token::GreaterOrEqual => Some(BinaryOperator::GreaterOrEqual),
            Token::Less => Some(BinaryOperator::Less),
            Token::LessOrEqual => Some(BinaryOperator::LessOrEqual),
            _ => None,
        };
        if let Some(operator) = operator {
            self.advance()?;
            expression = Expression::Binary {
                operator,
                left: Box::new(expression),
                right: Box::new(self.parse_unary()?),
            };
        }
        Ok(expression)
    }

    fn parse_unary(&mut self) -> Result<Expression, String> {
        if self.current == Token::Not {
            self.advance()?;
            return Ok(Expression::Not(Box::new(self.parse_unary()?)));
        }
        self.parse_primary()
    }

    fn parse_primary(&mut self) -> Result<Expression, String> {
        match self.advance()? {
            Token::String(value) => Ok(Expression::Literal(Value::String(value))),
            Token::Number(value) => serde_json::Number::from_f64(value)
                .map(Value::Number)
                .map(Expression::Literal)
                .ok_or_else(|| "条件表达式中的数字无效".to_string()),
            Token::Boolean(value) => Ok(Expression::Literal(Value::Bool(value))),
            Token::Null => Ok(Expression::Literal(Value::Null)),
            Token::Identifier(name) if self.current == Token::LeftParen => {
                self.advance()?;
                let mut arguments = Vec::new();
                if self.current != Token::RightParen {
                    loop {
                        arguments.push(self.parse_or()?);
                        if self.current != Token::Comma {
                            break;
                        }
                        self.advance()?;
                    }
                }
                if self.current != Token::RightParen {
                    return Err(format!("条件函数 {name} 缺少右括号"));
                }
                self.advance()?;
                Ok(Expression::Call { name, arguments })
            }
            Token::Identifier(reference) => Ok(Expression::Reference(reference)),
            Token::LeftParen => {
                let expression = self.parse_or()?;
                if self.current != Token::RightParen {
                    return Err("条件表达式缺少右括号".to_string());
                }
                self.advance()?;
                Ok(expression)
            }
            token => Err(format!("条件表达式缺少值，得到 {}", token.label())),
        }
    }
}
