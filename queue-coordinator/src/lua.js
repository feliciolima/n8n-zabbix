export const enqueueScript = `
local jobKey = KEYS[1]
local queueKey = KEYS[2]
local groupsKey = KEYS[3]

if redis.call('EXISTS', jobKey) == 1 then
  return { 'duplicate', redis.call('HGET', jobKey, 'status') or 'unknown', redis.call('LLEN', queueKey) }
end

local queueLength = redis.call('LLEN', queueKey)
local groupCount = tonumber(redis.call('GET', KEYS[4]) or '0')
if groupCount >= tonumber(ARGV[1]) then
  return { 'queue_full', 'rejected', groupCount }
end

redis.call('HSET', jobKey,
  'jobId', ARGV[2],
  'groupId', ARGV[3],
  'payload', ARGV[4],
  'status', 'queued',
  'attempt', '0',
  'createdAt', ARGV[5],
  'updatedAt', ARGV[5],
  'lastError', '')
redis.call('EXPIRE', jobKey, tonumber(ARGV[6]))
redis.call('RPUSH', queueKey, ARGV[2])
redis.call('INCR', KEYS[4])
redis.call('SADD', groupsKey, ARGV[3])
return { 'queued', 'queued', queueLength + 1 }
`;

export const claimScript = `
local queueKey = KEYS[1]
local activeKey = KEYS[2]
local groupsKey = KEYS[3]
local jobPrefix = ARGV[1]

if redis.call('EXISTS', activeKey) == 1 then
  return nil
end

while true do
  local jobId = redis.call('LPOP', queueKey)
  if not jobId then
    redis.call('SREM', groupsKey, ARGV[2])
    return nil
  end

  local jobKey = jobPrefix .. jobId
  local createdAt = tonumber(redis.call('HGET', jobKey, 'createdAt') or '0')
  if createdAt == 0 then
    redis.call('RPUSH', KEYS[4], jobId)
    local count = redis.call('DECR', KEYS[6])
    if count <= 0 then redis.call('DEL', KEYS[6]) end
  elseif tonumber(ARGV[3]) - createdAt > tonumber(ARGV[4]) then
    redis.call('HSET', jobKey, 'status', 'stale', 'updatedAt', ARGV[3], 'lastError', 'queue_wait_timeout')
    redis.call('EXPIRE', jobKey, tonumber(ARGV[5]))
    redis.call('RPUSH', KEYS[4], jobId)
    local count = redis.call('DECR', KEYS[6])
    if count <= 0 then redis.call('DEL', KEYS[6]) end
    redis.call('HINCRBY', KEYS[7], 'stale', 1)
  else
    redis.call('SET', activeKey, jobId, 'PX', tonumber(ARGV[6]))
    redis.call('ZADD', KEYS[5], tonumber(ARGV[3]) + tonumber(ARGV[6]), jobId .. '|' .. ARGV[2])
    local attempt = redis.call('HINCRBY', jobKey, 'attempt', 1)
    redis.call('HSET', jobKey, 'status', 'active', 'updatedAt', ARGV[3])
    return { jobId, attempt, redis.call('HGET', jobKey, 'payload') }
  end
end
`;

export const completeScript = `
if redis.call('GET', KEYS[1]) ~= ARGV[1] then return 0 end
redis.call('DEL', KEYS[1])
redis.call('ZREM', KEYS[3], ARGV[1] .. '|' .. ARGV[4])
redis.call('HSET', KEYS[2], 'status', 'complete', 'updatedAt', ARGV[2], 'lastError', '')
redis.call('EXPIRE', KEYS[2], tonumber(ARGV[3]))
local count = redis.call('DECR', KEYS[4])
if count <= 0 then redis.call('DEL', KEYS[4]) end
return 1
`;

export const failScript = `
if redis.call('GET', KEYS[1]) ~= ARGV[1] then return { 'lease_lost', 0 } end
redis.call('DEL', KEYS[1])
redis.call('ZREM', KEYS[5], ARGV[1] .. '|' .. ARGV[7])
local attempt = tonumber(redis.call('HGET', KEYS[2], 'attempt') or '1')
redis.call('HSET', KEYS[2], 'updatedAt', ARGV[2], 'lastError', ARGV[3])

if attempt >= tonumber(ARGV[4]) then
  redis.call('HSET', KEYS[2], 'status', 'dead')
  redis.call('EXPIRE', KEYS[2], tonumber(ARGV[5]))
  redis.call('RPUSH', KEYS[4], ARGV[1])
  local count = redis.call('DECR', KEYS[6])
  if count <= 0 then redis.call('DEL', KEYS[6]) end
  return { 'dead', attempt }
end

redis.call('HSET', KEYS[2], 'status', 'delayed')
redis.call('ZADD', KEYS[3], tonumber(ARGV[6]), ARGV[1] .. '|' .. ARGV[7])
return { 'retry', attempt }
`;

export const promoteDelayedScript = `
local entries = redis.call('ZRANGEBYSCORE', KEYS[1], '-inf', ARGV[1], 'LIMIT', 0, ARGV[2])
for _, entry in ipairs(entries) do
  if redis.call('ZREM', KEYS[1], entry) == 1 then
    local separator = string.find(entry, '|', 1, true)
    if separator then
      local jobId = string.sub(entry, 1, separator - 1)
      local groupId = string.sub(entry, separator + 1)
      redis.call('RPUSH', ARGV[3] .. groupId, jobId)
      redis.call('SADD', KEYS[2], groupId)
    end
  end
end
return #entries
`;

export const renewLeaseScript = `
if redis.call('GET', KEYS[1]) ~= ARGV[1] then return 0 end
redis.call('PEXPIRE', KEYS[1], tonumber(ARGV[2]))
redis.call('ZADD', KEYS[2], tonumber(ARGV[3]) + tonumber(ARGV[2]), ARGV[1] .. '|' .. ARGV[4])
return 1
`;

export const recoverExpiredScript = `
local entries = redis.call('ZRANGEBYSCORE', KEYS[1], '-inf', ARGV[1], 'LIMIT', 0, ARGV[2])
for _, entry in ipairs(entries) do
  if redis.call('ZREM', KEYS[1], entry) == 1 then
    local separator = string.find(entry, '|', 1, true)
    if separator then
      local jobId = string.sub(entry, 1, separator - 1)
      local groupId = string.sub(entry, separator + 1)
      local activeKey = ARGV[3] .. groupId
      if redis.call('GET', activeKey) == jobId then redis.call('DEL', activeKey) end
      local jobKey = ARGV[4] .. jobId
      if redis.call('HGET', jobKey, 'status') == 'active' then
        redis.call('HSET', jobKey, 'status', 'queued', 'updatedAt', ARGV[1], 'lastError', 'lease_expired')
        redis.call('LPUSH', ARGV[5] .. groupId, jobId)
        redis.call('SADD', KEYS[2], groupId)
      end
    end
  end
end
return #entries
`;
