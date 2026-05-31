package rabbitmq

import (
	"context"
	"encoding/json"
	"fmt"
	"time"

	amqp "github.com/rabbitmq/amqp091-go"
)

type Client struct {
	conn     *amqp.Connection
	channel  *amqp.Channel
	queue    string
	exchange string
	url      string
}

type AudioTaskMessage struct {
	AudioID   string `json:"audio_id"`
	FilePath  string `json:"file_path"`
	Filename  string `json:"filename"`
	FileSize  int64  `json:"file_size"`
	CreatedAt int64  `json:"created_at"`
}

func NewClient(url, queue, exchange string) (*Client, error) {
	client := &Client{
		url:      url,
		queue:    queue,
		exchange: exchange,
	}

	if err := client.connect(); err != nil {
		return nil, err
	}

	return client, nil
}

func (c *Client) connect() error {
	conn, err := amqp.Dial(c.url)
	if err != nil {
		return fmt.Errorf("failed to connect to RabbitMQ: %w", err)
	}

	ch, err := conn.Channel()
	if err != nil {
		conn.Close()
		return fmt.Errorf("failed to open channel: %w", err)
	}

	if err := ch.ExchangeDeclare(
		c.exchange,
		"direct",
		true,
		false,
		false,
		false,
		nil,
	); err != nil {
		ch.Close()
		conn.Close()
		return fmt.Errorf("failed to declare exchange: %w", err)
	}

	q, err := ch.QueueDeclare(
		c.queue,
		true,
		false,
		false,
		false,
		nil,
	)
	if err != nil {
		ch.Close()
		conn.Close()
		return fmt.Errorf("failed to declare queue: %w", err)
	}

	if err := ch.QueueBind(q.Name, q.Name, c.exchange, false, nil); err != nil {
		ch.Close()
		conn.Close()
		return fmt.Errorf("failed to bind queue: %w", err)
	}

	if err := ch.Qos(1, 0, false); err != nil {
		ch.Close()
		conn.Close()
		return fmt.Errorf("failed to set QoS: %w", err)
	}

	c.conn = conn
	c.channel = ch

	go func() {
		connErr := <-conn.NotifyClose(make(chan *amqp.Error))
		if connErr != nil {
			fmt.Printf("RabbitMQ connection closed: %v, will reconnect on next publish\n", connErr)
		}
	}()

	return nil
}

func (c *Client) ensureConnection() error {
	if c.conn == nil || c.conn.IsClosed() {
		return c.connect()
	}
	return nil
}

func (c *Client) PublishTask(ctx context.Context, task *AudioTaskMessage) error {
	if err := c.ensureConnection(); err != nil {
		return fmt.Errorf("failed to reconnect: %w", err)
	}

	body, err := json.Marshal(task)
	if err != nil {
		return fmt.Errorf("failed to marshal task: %w", err)
	}

	publishCtx, cancel := context.WithTimeout(ctx, 5*time.Second)
	defer cancel()

	err = c.channel.PublishWithContext(
		publishCtx,
		c.exchange,
		c.queue,
		false,
		false,
		amqp.Publishing{
			DeliveryMode: amqp.Persistent,
			ContentType:  "application/json",
			Body:         body,
			Timestamp:    time.Now(),
		},
	)
	if err != nil {
		c.Close()
		return fmt.Errorf("failed to publish message: %w", err)
	}

	return nil
}

func (c *Client) Close() error {
	if c.channel != nil {
		c.channel.Close()
	}
	if c.conn != nil && !c.conn.IsClosed() {
		c.conn.Close()
	}
	return nil
}
