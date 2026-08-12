window["房间"]={
  "id": "房间",
  "title": "房间",
  "steps": [
    {
      "commands": [
        {
          "type": "sceneNote",
          "items": [
            {
              "key": "场景",
              "value": "房间",
              "line": 2,
              "fieldId": "scene"
            },
            {
              "key": "时间",
              "value": "未知",
              "line": 3,
              "fieldId": "time"
            }
          ],
          "line": 1,
          "display": {
            "action": "open",
            "location": "房间",
            "time": "未知"
          }
        }
      ]
    },
    {
      "commands": [
        {
          "type": "bg",
          "desc": "BgGroup1",
          "line": 6,
          "layers": [
            {
              "id": "far",
              "assetName": "bg1",
              "assetFile": "assets/img/dwadsssssssss.png",
              "z": 0,
              "depth": 0.3
            }
          ],
          "assetFile": "assets/img/dwadsssssssss.png"
        },
        {
          "type": "say",
          "speaker": "羽月 莉可",
          "text": "ok，首先，非常欢迎你，新来的小魔法师~",
          "line": 7
        },
        {
          "type": "spriteShow",
          "char": "羽月 莉可",
          "expr": "开心",
          "slot": "主位",
          "line": 8,
          "assetFile": "assets/sprite/羽月 莉可/2.png"
        }
      ]
    },
    {
      "commands": [
        {
          "type": "say",
          "speaker": "羽月 莉可",
          "text": "这里是“命运之轮”视觉小说工作室的教程小屋",
          "line": 10
        }
      ]
    },
    {
      "commands": [
        {
          "type": "say",
          "speaker": "羽月 莉可",
          "text": "先来介绍一下自己，我叫莉可",
          "line": 12
        }
      ]
    },
    {
      "commands": [
        {
          "type": "spriteChange",
          "char": "羽月 莉可",
          "expr": "思考",
          "line": 14,
          "assetFile": "assets/sprite/羽月 莉可/3.png"
        },
        {
          "type": "say",
          "speaker": "羽月 莉可",
          "text": "我是一位异界魔女，准确的说，是这个VNStudio的开发者构思的美少女游戏中的角色",
          "line": 15
        }
      ]
    },
    {
      "commands": [
        {
          "type": "say",
          "speaker": "羽月 莉可",
          "text": "我是一位异界魔女，准确的说，是这个VNStudio的开发者构思的美少女游戏中的角色",
          "line": 17
        }
      ]
    }
  ]
};
