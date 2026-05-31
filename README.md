# 音频指纹提取系统

一个基于微服务架构的音频指纹提取和相似度查询系统。

## 系统架构

```
┌─────────────────┐     HTTP     ┌─────────────────┐    RabbitMQ    ┌─────────────────┐
│   React 前端    │─────────────▶│  Go API Gateway │──────────────▶│  Python Worker  │
│  (上传/查询)    │              │  (REST API)     │                │  (指纹提取)     │
└─────────────────┘              └─────────────────┘                └────────┬────────┘
                                                                             │
                                                                             │ gRPC
                                                                             ▼
                                 ┌─────────────────┐              ┌─────────────────┐
                                 │   PostgreSQL    │◀─────────────│   gRPC 服务     │
                                 │   (存储指纹)    │              │   (查询接口)     │
                                 └─────────────────┘              └─────────────────┘
```

## 技术栈

- **前端**: React 18 + Vite + TailwindCSS
- **API Gateway**: Go + Gin + RabbitMQ + gRPC Client
- **Worker**: Python + pika (RabbitMQ) + psycopg2 + gRPC Server
- **消息队列**: RabbitMQ
- **数据库**: PostgreSQL 15
- **音频指纹**: Chromaprint (fpcalc)
- **服务编排**: Docker Compose

## 数据库设计

### 表结构

1. **audio_metadata** - 音频元数据表
   - `audio_id` (UUID, PK) - 音频唯一标识
   - `filename` - 原始文件名
   - `file_size` - 文件大小
   - `duration` - 音频时长
   - `sample_rate` - 采样率
   - `channels` - 声道数
   - `bit_rate` - 比特率
   - `status` - 处理状态 (pending/processing/completed/failed)
   - `error_message` - 错误信息
   - `created_at` - 创建时间
   - `processed_at` - 处理完成时间

2. **audio_fingerprints** - 音频指纹表
   - `audio_id` (UUID, PK, FK) - 音频ID
   - `fingerprint` (INTEGER[]) - 指纹特征向量
   - `duration` - 音频时长
   - `fingerprint_version` - 指纹算法版本
   - `algorithm` - 算法名称
   - `created_at` - 创建时间

3. **fingerprint_subfingerprints** - 子指纹倒排索引表
   - `id` (BIGSERIAL, PK)
   - `audio_id` (UUID, FK) - 音频ID
   - `subfingerprint` (INTEGER) - 子指纹值
   - `position` - 在指纹中的位置
   - `created_at` - 创建时间
   - 索引: `subfingerprint` (用于快速相似度匹配)

4. **similarity_queries** - 相似度查询记录表
   - `query_id` (UUID, PK)
   - `query_fingerprint` (INTEGER[]) - 查询的指纹
   - `threshold` - 相似度阈值
   - `total_matches` - 匹配结果数
   - `created_at` - 查询时间

5. **similarity_results** - 相似度查询结果表
   - `id` (BIGSERIAL, PK)
   - `query_id` (UUID, FK) - 查询ID
   - `audio_id` (UUID, FK) - 匹配的音频ID
   - `similarity_score` - 相似度分数
   - `match_count` - 匹配的子指纹数量
   - `created_at` - 创建时间

### 核心函数

- `hamming_distance(arr1, arr2)` - 计算汉明距离
- `fingerprint_similarity(arr1, arr2)` - 计算指纹相似度
- `query_similar_fingerprints(query_fp, threshold, limit)` - 查询相似指纹
- `insert_fingerprint(audio_id, fingerprint, duration)` - 插入指纹并建立索引
- `mark_audio_failed(audio_id, error_message)` - 标记处理失败

## 快速开始

### 前置要求

- Docker & Docker Compose
- Go 1.21+
- Python 3.9+
- Node.js 18+
- fpcalc (Chromaprint 工具，可选，用于真实指纹提取)

### 安装 fpcalc (可选)

**macOS**:
```bash
brew install chromaprint
```

**Ubuntu/Debian**:
```bash
sudo apt-get install libchromaprint-tools
```

**Windows**:
从 [AcoustID](https://acoustid.org/chromaprint) 下载并添加到 PATH

### 启动步骤

1. **启动基础设施服务**
```bash
make run-infra
# 或
docker-compose up -d
```

2. **安装依赖**
```bash
make install
```

3. **启动 API Gateway** (终端 1)
```bash
make run-api
```

4. **启动 Worker 服务** (终端 2)
```bash
make run-worker
```

5. **启动前端** (终端 3)
```bash
make run-frontend
```

### 访问地址

- 前端: http://localhost:3000
- API Gateway: http://localhost:8080
- RabbitMQ 管理界面: http://localhost:15672 (guest/guest)
- PostgreSQL: localhost:5432 (audio/audio123)

## API 接口文档

### 1. 上传音频

**POST** `/api/upload`

请求: `multipart/form-data`
- `file`: 音频文件 (MP3/WAV, 最大 50MB)

响应 (202 Accepted):
```json
{
  "audio_id": "550e8400-e29b-41d4-a716-446655440000",
  "filename": "song.mp3",
  "file_size": 5242880,
  "status": "pending",
  "created_at": 1703712000
}
```

### 2. 查询相似音频

**POST** `/api/query`

请求 (application/json):
```json
{
  "fingerprint": [12345, 67890, 13579, ...],
  "threshold": 0.7,
  "limit": 10
}
```

响应 (200 OK):
```json
{
  "results": [
    {
      "audio_id": "550e8400-e29b-41d4-a716-446655440000",
      "filename": "song.mp3",
      "similarity": 0.95,
      "created_at": 1703712000
    }
  ]
}
```

### 3. 获取音频处理状态

**GET** `/api/audio/:id/status`

响应 (200 OK):
```json
{
  "audio_id": "550e8400-e29b-41d4-a716-446655440000",
  "status": "completed",
  "created_at": 1703712000,
  "processed_at": 1703712010
}
```

### 4. 获取音频指纹

**GET** `/api/audio/:id/fingerprint`

响应 (200 OK):
```json
{
  "audio_id": "550e8400-e29b-41d4-a716-446655440000",
  "fingerprint": [12345, 67890, 13579, ...],
  "created_at": 1703712000
}
```

### 5. 健康检查

**GET** `/api/health`

响应 (200 OK):
```json
{
  "status": "ok",
  "time": 1703712000
}
```

## gRPC 接口定义

### 服务

```protobuf
service FingerprintService {
  rpc QuerySimilarAudios(QuerySimilarRequest) returns (QuerySimilarResponse);
  rpc GetAudioFingerprint(GetFingerprintRequest) returns (GetFingerprintResponse);
  rpc GetAudioStatus(GetStatusRequest) returns (GetStatusResponse);
}
```

### 消息

```protobuf
message QuerySimilarRequest {
  repeated uint32 fingerprint = 1;
  double threshold = 2;
  int32 limit = 3;
}

message QuerySimilarResponse {
  repeated SimilarAudio results = 1;
}

message SimilarAudio {
  string audio_id = 1;
  string filename = 2;
  double similarity = 3;
  int64 created_at = 4;
}
```

## 项目结构

```
tm26/
├── api-gateway/              # Go API Gateway
│   ├── main.go               # 主程序入口
│   ├── go.mod
│   ├── .env
│   ├── Makefile
│   ├── internal/
│   │   ├── config/           # 配置管理
│   │   ├── rabbitmq/         # RabbitMQ 客户端
│   │   ├── grpc/             # gRPC 客户端
│   │   └── handlers/         # HTTP 处理器
│   └── proto/go/             # 生成的 gRPC Go 代码
├── worker/                   # Python Worker 服务
│   ├── main.py               # 主程序入口
│   ├── requirements.txt
│   ├── .env
│   ├── Makefile
│   ├── config.py             # 配置管理
│   ├── database.py           # 数据库操作
│   ├── fingerprint_extractor.py  # 指纹提取
│   ├── consumer.py           # RabbitMQ 消费者
│   ├── grpc_service.py       # gRPC 服务
│   └── proto/                # 生成的 gRPC Python 代码
├── frontend/                 # React 前端
│   ├── src/
│   │   ├── components/       # React 组件
│   │   ├── pages/            # 页面组件
│   │   ├── services/         # API 服务
│   │   ├── App.jsx
│   │   ├── main.jsx
│   │   └── index.css
│   ├── package.json
│   ├── vite.config.js
│   ├── tailwind.config.js
│   └── Makefile
├── proto/                    # gRPC 协议定义
│   └── fingerprint.proto
├── migrations/               # 数据库迁移
│   ├── 001_init.sql
│   └── 002_functions.sql
├── docker-compose.yml        # Docker 服务编排
├── Makefile                  # 项目管理
└── README.md
```

## 相似度匹配算法

系统采用基于倒排索引的快速相似度匹配：

1. **指纹提取**: 使用 Chromaprint 将音频转换为 32 位整数数组（每 0.125 秒一个子指纹）
2. **倒排索引**: 将每个子指纹作为键，存储包含该子指纹的音频ID列表
3. **候选筛选**: 查询时，先找出与查询指纹共享子指纹的候选音频
4. **精确计算**: 对候选音频计算完整的汉明距离，得到最终相似度

相似度计算公式:
```
similarity = 1 - (hamming_distance / max_length)
```

其中汉明距离是两个指纹数组中对应位置不同的元素数量。

## 常见问题

### 1. fpcalc 未找到怎么办？

系统会自动降级到模拟指纹提取模式，用于开发测试。生产环境请确保安装 fpcalc。

### 2. 如何重新生成 gRPC 代码？

**Go**:
```bash
cd api-gateway
make proto
```

**Python**:
```bash
cd worker
make proto
```

### 3. 如何重置数据库？

```bash
docker-compose down -v
docker-compose up -d
```

### 4. 支持哪些音频格式？

目前支持 MP3 和 WAV 格式。如需支持更多格式，可以在 `api-gateway/.env` 中添加扩展名，并确保 fpcalc 支持该格式。

## 许可证

MIT License
