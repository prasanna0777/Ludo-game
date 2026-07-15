from django.urls import path

from . import views

urlpatterns = [
    path("", views.home, name="home"),
    path("play/<str:mode>/", views.local_game, name="local_game"),
    path("room/create/", views.create_room, name="create_room"),
    path("room/join/", views.join_room, name="join_room"),
    path("room/<str:code>/", views.online_room, name="online_room"),
    path("api/save/", views.save_game, name="save_game"),
    path("api/save/<uuid:save_id>/", views.load_game, name="load_game"),
    path("api/saves/", views.list_saves, name="list_saves"),
    path("api/match/record/", views.record_match, name="record_match"),
    path("api/stats/", views.stats, name="stats"),
]
